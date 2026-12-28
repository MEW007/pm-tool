// Minimal PostgREST stand-in for the local UI tests (tests/ui/README.md): translates the supabase-js
// calls this app makes into SQL, executed as role `authenticated` with
// app.uid = JWT sub, so the real RLS policies of the migrations apply.
const http = require('http')
const { Pool, types } = require('pg')
// Return DATE columns as 'YYYY-MM-DD' strings, like PostgREST does (not as JS Date objects).
types.setTypeParser(1082, (v) => v)
const pool = new Pool({ host: process.env.PGHOST, port: +process.env.PGPORT, user: 'postgres', database: process.env.PGDATABASE || 'e2e' })
const log = []

function ident(s) {
  if (!/^[a-z_][a-z0-9_]*$/.test(s)) throw Object.assign(new Error('bad identifier ' + s), { status: 400 })
  return '"' + s + '"'
}

function whereClause(params, vals) {
  const w = []
  for (const [k, v] of params) {
    if (['select', 'order', 'limit', 'offset', 'columns'].includes(k)) continue
    const m = v.match(/^(eq|neq|is|in|ilike|like|lt|lte|gt|gte)\.([\s\S]*)$/)
    if (!m) continue
    const op = m[1]
    const raw = m[2]
    if (op === 'is') {
      w.push(`${ident(k)} is ${raw === 'null' ? 'null' : raw === 'true' ? 'true' : 'false'}`)
      continue
    }
    if (op === 'in') {
      const items = raw.replace(/^\(|\)$/g, '').split(',').map((x) => x.replace(/^"|"$/g, ''))
      vals.push(items)
      w.push(`${ident(k)} = any($${vals.length})`)
      continue
    }
    vals.push(raw)
    const sqlOp = { eq: ' = ', neq: ' <> ', ilike: ' ilike ', like: ' like ', lt: ' < ', lte: ' <= ', gt: ' > ', gte: ' >= ' }[op]
    w.push(`${ident(k)}${sqlOp}$${vals.length}`)
  }
  return w.length ? ' where ' + w.join(' and ') : ''
}

function selectList(s) {
  if (!s || s === '*') return '*'
  return s.split(',').map((x) => x.trim()).filter(Boolean).map(ident).join(', ')
}

function orderBy(s) {
  if (!s) return ''
  return (
    ' order by ' +
    s
      .split(',')
      .map((p) => {
        const [c, d, n] = p.split('.')
        const nulls = n === 'nullsfirst' ? ' nulls first' : n === 'nullslast' ? ' nulls last' : ''
        return `${ident(c)} ${d === 'desc' ? 'desc' : 'asc'}${nulls}`
      })
      .join(', ')
  )
}

function jwtSub(req) {
  const token = (req.headers.authorization || '').replace(/^Bearer /, '')
  try {
    return JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()).sub || ''
  } catch (e) {
    return ''
  }
}

function send(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json' })
  res.end(body === undefined ? '' : JSON.stringify(body))
}

http
  .createServer(async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS')
    res.setHeader('Access-Control-Allow-Headers', req.headers['access-control-request-headers'] || '*')
    res.setHeader('Access-Control-Expose-Headers', 'content-range')
    if (req.method === 'OPTIONS') {
      res.writeHead(204)
      return res.end()
    }
    const url = new URL(req.url, 'http://x')
    if (url.pathname === '/__log') return send(res, 200, log)
    if (url.pathname.startsWith('/auth/v1/')) return send(res, 200, {})
    const m = url.pathname.match(/^\/rest\/v1\/(rpc\/)?([a-z_]+)$/)
    if (!m) return send(res, 404, { message: 'not found' })
    let body = ''
    for await (const c of req) body += c
    const client = await pool.connect()
    const uid = jwtSub(req)
    try {
      const isRpc = !!m[1]
      const table = ident(m[2])
      const p = url.searchParams
      const vals = []
      const wantRows = (req.headers.prefer || '').includes('return=representation')
      let sql
      if (isRpc && req.method === 'POST') {
        // POST /rest/v1/rpc/fn {arg: value} -> select fn(arg => value)
        const args = JSON.parse(body || '{}')
        const named = Object.keys(args).map((k) => { vals.push(args[k]); return `${ident(k)} => $${vals.length}` }).join(', ')
        sql = `select ${table}(${named}) as result`
      } else if (req.method === 'GET') {
        const limit = p.get('limit') ? ' limit ' + Number(p.get('limit')) : ''
        sql = `select ${selectList(p.get('select'))} from ${table}${whereClause(p, vals)}${orderBy(p.get('order'))}${limit}`
      } else if (req.method === 'POST') {
        const rows = [].concat(JSON.parse(body || '{}'))
        const cols = Object.keys(rows[0])
        const tuples = rows.map((r) => '(' + cols.map((c) => { vals.push(r[c]); return `$${vals.length}` }).join(', ') + ')')
        sql = `insert into ${table} (${cols.map(ident).join(', ')}) values ${tuples.join(', ')}`
        if (wantRows) sql += ` returning ${selectList(p.get('select'))}`
      } else if (req.method === 'PATCH') {
        const obj = JSON.parse(body || '{}')
        const set = Object.keys(obj).map((c) => { vals.push(obj[c]); return `${ident(c)} = $${vals.length}` }).join(', ')
        sql = `update ${table} set ${set}${whereClause(p, vals)}`
        if (wantRows) sql += ` returning ${selectList(p.get('select'))}`
      } else if (req.method === 'DELETE') {
        sql = `delete from ${table}${whereClause(p, vals)}`
      } else {
        return send(res, 405, { message: 'method not allowed' })
      }
      await client.query('begin')
      await client.query(`set local role ${uid ? 'authenticated' : 'anon'}`)
      await client.query(`select set_config('app.uid', $1, true)`, [uid])
      const r = await client.query(sql, vals)
      await client.query('commit')
      log.push({ uid, method: req.method, sql, rows: r.rowCount })
      if (isRpc) return send(res, 200, r.rows[0] ? r.rows[0].result : null)
      if (req.method === 'GET') {
        if ((req.headers.accept || '').includes('vnd.pgrst.object')) {
          if (r.rows.length !== 1) {
            return send(res, 406, {
              code: 'PGRST116',
              details: `The result contains ${r.rows.length} rows`,
              hint: null,
              message: 'JSON object requested, multiple (or no) rows returned',
            })
          }
          return send(res, 200, r.rows[0])
        }
        return send(res, 200, r.rows)
      }
      if (wantRows) return send(res, req.method === 'POST' ? 201 : 200, r.rows)
      res.writeHead(req.method === 'POST' ? 201 : 204)
      res.end()
    } catch (e) {
      try {
        await client.query('rollback')
      } catch (x) {
        /* ignore */
      }
      log.push({ uid, method: req.method, error: e.message })
      const status = e.status || (e.code === '42501' ? 403 : e.code === '23505' ? 409 : 400)
      send(res, status, { code: e.code || 'PGRST', message: e.message, details: e.detail || null, hint: e.hint || null })
    } finally {
      client.release()
    }
  })
  .listen(Number(process.env.SHIM_PORT || 3999), () => console.log('shim listening'))
