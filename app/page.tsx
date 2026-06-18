import Link from "next/link";
import { GAMES } from "@/lib/games";

export default function Hub() {
  return (
    <main className="mx-auto flex min-h-[100dvh] max-w-md flex-col px-5 pb-12 pt-12">
      <header className="mb-8">
        <h1 className="text-4xl font-bold tracking-tight text-ink">arcade</h1>
        <p className="mt-1 text-sm text-ink/50">
          a cozy little hub of minigames
        </p>
      </header>

      <div className="flex flex-col gap-3">
        {GAMES.map((g, i) => {
          const inner = (
            <>
              <div
                className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl text-2xl shadow-inner"
                style={{ backgroundColor: g.accent }}
              >
                {g.emoji}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-lg font-semibold text-ink">
                    {g.title}
                  </span>
                  {!g.ready && (
                    <span className="rounded-full bg-line px-2 py-0.5 text-[11px] font-medium uppercase tracking-wide text-ink/50">
                      soon
                    </span>
                  )}
                </div>
                <p className="truncate text-sm text-ink/50">{g.tagline}</p>
              </div>
              {g.ready && (
                <span className="text-2xl text-ink/30 transition group-hover:translate-x-0.5 group-hover:text-ink/60">
                  →
                </span>
              )}
            </>
          );

          const base =
            "flex items-center gap-4 rounded-3xl bg-paper p-4 ring-1 ring-line";

          return g.ready ? (
            <Link
              key={g.slug || i}
              href={`/${g.slug}`}
              className={`group ${base} shadow-[0_8px_30px_-14px_rgba(80,60,30,0.3)] transition hover:-translate-y-0.5 hover:shadow-[0_12px_34px_-12px_rgba(80,60,30,0.35)] active:scale-[0.99]`}
            >
              {inner}
            </Link>
          ) : (
            <div
              key={g.slug || i}
              className={`${base} cursor-default opacity-60`}
              aria-disabled
            >
              {inner}
            </div>
          );
        })}
      </div>

      <p className="mt-auto pt-10 text-center text-xs text-ink/30">
        made with care · plays best on a phone
      </p>
    </main>
  );
}
