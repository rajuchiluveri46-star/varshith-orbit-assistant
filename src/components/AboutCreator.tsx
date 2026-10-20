import { useEffect } from "react";
import { Cpu, HeartHandshake, MapPin, X } from "lucide-react";

type AboutCreatorProps = {
  open: boolean;
  onClose: () => void;
};

const CREATOR_ROWS = [
  { id: "inventor", value: "Invented by Chiluveri Varshith", icon: Cpu, accent: true },
  { id: "origin", value: "From Gandhinagar Village", icon: MapPin, accent: false },
  { id: "best-friend", value: "Best Friend: Sushanth", icon: HeartHandshake, accent: false },
] as const;

export function AboutCreator({ open, onClose }: AboutCreatorProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-end bg-background/80 p-3 backdrop-blur-sm sm:place-items-center"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="about-creator-title"
        className="glass w-full max-w-md animate-msg space-y-4 overflow-y-auto rounded-2xl p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 id="about-creator-title" className="font-display text-lg tracking-widest neon-text">
            ABOUT THE CREATOR
          </h2>
          <button
            onClick={onClose}
            aria-label="Close about section"
            className="grid size-11 shrink-0 place-items-center rounded-full glass text-primary transition hover:neon-box active:scale-95"
          >
            <X className="size-5" />
          </button>
        </div>

        <div className="h-px w-full bg-gradient-to-r from-transparent via-primary/60 to-transparent" />

        <ul className="space-y-3">
          {CREATOR_ROWS.map(({ id, value, icon: Icon, accent }) => (
            <li
              key={id}
              className="flex items-center gap-3 rounded-xl border border-primary/25 bg-muted/50 p-3 transition hover:border-primary/60"
            >
              <span className="grid size-10 shrink-0 place-items-center rounded-full border border-primary/40 bg-background/60 text-primary neon-box">
                <Icon className="size-5" />
              </span>
              <span
                className={`text-base font-semibold leading-snug ${accent ? "neon-text font-display tracking-wide" : "text-foreground"}`}
              >
                {value}
              </span>
            </li>
          ))}
        </ul>

        <p className="text-center text-xs uppercase tracking-[0.25em] text-muted-foreground">
          VARSHITH AI — Your Personal AI Assistant
        </p>
      </div>
    </div>
  );
}
