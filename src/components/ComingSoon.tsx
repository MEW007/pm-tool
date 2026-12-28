export default function ComingSoon({ title, phase }: { title: string; phase: string }) {
  return (
    <div>
      <h1>{title}</h1>
      <p className="muted">Komt in {phase} (zie BUILD_PLAN.md).</p>
    </div>
  )
}
