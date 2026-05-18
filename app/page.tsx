import Game from "./Game";

export default function Page() {
  return (
    <main className="min-h-screen flex flex-col items-center p-4 gap-3">
      <h1 className="text-3xl font-extrabold tracking-tight">🍄 Super Plumber Bros</h1>
      <p className="text-sm text-slate-300">
        ← → or A/D to move · Space / W / ↑ to jump · Stomp enemies · Grab coins · Reach the flag
      </p>
      <Game />
      <p className="text-xs text-slate-400">Tip: hold jump to leap higher.</p>
    </main>
  );
}
