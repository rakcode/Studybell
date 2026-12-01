import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import { useApp } from "../lib/store";
import { Button } from "./ui";
import { Mascot, type Mood } from "./Mascot";
import { useActivePack } from "../lib/buddy";

/** 4–6 digit PIN field: a hidden numeric input shown as six dots. */
export function PinInput({
  value,
  onChange,
  onSubmit,
  autoFocus,
  label,
  error,
}: {
  value: string;
  onChange: (v: string) => void;
  onSubmit?: () => void;
  autoFocus?: boolean;
  label: string;
  error?: boolean;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [focused, setFocused] = useState(false);
  return (
    <div className={`relative inline-flex cursor-text gap-2.5 ${error ? "pin-shake" : ""}`} onClick={() => ref.current?.focus()}>
      {Array.from({ length: 6 }).map((_, i) => {
        const filled = i < value.length;
        const optional = i >= 4;
        const active = focused && i === Math.min(value.length, 5);
        return (
          <span
            key={i}
            className={`grid h-11 w-10 place-items-center rounded-lg border bg-surface transition-colors ${
              error ? "border-danger" : active ? "border-accent" : optional && !filled ? "border-dashed border-line" : "border-line-strong"
            }`}
          >
            {filled && <span className="pop h-2.5 w-2.5 rounded-full bg-ink" />}
          </span>
        );
      })}
      <input
        ref={ref}
        aria-label={label}
        autoFocus={autoFocus}
        inputMode="numeric"
        type="password"
        autoComplete="off"
        value={value}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 6))}
        onKeyDown={(e) => e.key === "Enter" && value.length >= 4 && onSubmit?.()}
        className="absolute inset-0 opacity-0"
      />
    </div>
  );
}

export function LockScreen() {
  const { lock, refreshLock } = useApp();
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [mood, setMood] = useState<Mood>("happy");
  const [wait, setWait] = useState(0);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const submit = async () => {
    if (pin.length < 4 || wait > 0) return;
    const r = await api.unlock(pin);
    if (r.ok) {
      setMood("cheer");
      setTimeout(refreshLock, 250);
      return;
    }
    setPin("");
    setMood("stern");
    if (r.waitSeconds) {
      setWait(r.waitSeconds);
      setError("Too many tries. Take a breath.");
    } else setError("That's not it. Try again.");
    setTimeout(() => setMood("worried"), 1200);
  };

  const hour = new Date().getHours();
  const greet = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  return (
    <div className="grid h-full place-items-center bg-paper px-6">
      <div className="rise flex flex-col items-center text-center">
        <Mascot mood={mood} action={error ? undefined : "covereyes"} size={110} />
        <h1 className="mt-4 font-serif text-[26px] font-semibold">
          {greet}, {lock?.profile?.name ?? "there"}
        </h1>
        <p className="mt-1 mb-6 text-[13.5px] text-ink-2">Enter your PIN to open Studybell.</p>
        <PinInput label="PIN" value={pin} onChange={(v) => (setPin(v), setError(null))} onSubmit={submit} autoFocus error={!!error && mood === "stern"} />
        <div className="mt-3 h-5 text-[12.5px] text-danger">{wait > 0 ? `Try again in ${wait}s` : error}</div>
        <Button variant="primary" className="mt-3" disabled={pin.length < 4 || wait > 0} onClick={submit}>
          Unlock
        </Button>
        <p className="mt-8 max-w-[320px] text-[11.5px] text-ink-3">
          Forgot your PIN? Quit Studybell from the tray and start it once with <code className="font-mono">--reset-pin</code>.
        </p>
      </div>
    </div>
  );
}

export function ProfileSetup({ onDone }: { onDone: () => void }) {
  const buddyName = useActivePack()?.pack.name ?? "Missy";
  const { toast } = useApp();
  const [name, setName] = useState("");
  const [pin, setPin] = useState("");
  const [confirm, setConfirm] = useState("");
  const [stage, setStage] = useState<"name" | "pin" | "confirm">("name");
  const [err, setErr] = useState<string | null>(null);

  const save = async () => {
    if (confirm !== pin) {
      setErr("PINs don't match. Let's try that again.");
      setPin("");
      setConfirm("");
      setStage("pin");
      return;
    }
    try {
      await api.saveProfile(name, pin, null);
      onDone();
    } catch (e) {
      toast(String(e), "error");
    }
  };

  return (
    <>
      <Mascot mood={stage === "name" ? "cheer" : "curious"} action={stage === "name" ? "wave" : "covereyes"} size={84}>
        {stage === "name" ? `Hi! I'm ${buddyName}, your study buddy. What should I call you?` : stage === "pin" ? `Nice to meet you, ${name}! Pick a 4–6 digit PIN to keep your notes private.` : "One more time, just to be sure."}
      </Mascot>
      <div className="mt-7">
        {stage === "name" ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (name.trim()) setStage("pin");
            }}
            className="flex gap-2"
          >
            <input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your name"
              maxLength={40}
              className="w-[260px] rounded-md border border-line bg-surface px-3 py-2 text-[14px] outline-none focus:border-line-strong"
            />
            <Button variant="primary" disabled={!name.trim()}>
              Continue
            </Button>
          </form>
        ) : stage === "pin" ? (
          <div>
            <PinInput key="p1" label="New PIN" value={pin} onChange={(v) => (setPin(v), setErr(null))} onSubmit={() => setStage("confirm")} autoFocus />
            <div className="mt-2 h-5 text-[12.5px] text-danger">{err}</div>
            <div className="mt-2 flex gap-2">
              <Button variant="primary" disabled={pin.length < 4} onClick={() => setStage("confirm")}>
                Next
              </Button>
              <Button variant="ghost" onClick={() => setStage("name")}>
                Back
              </Button>
            </div>
          </div>
        ) : (
          <div>
            <PinInput key="p2" label="Confirm PIN" value={confirm} onChange={setConfirm} onSubmit={save} autoFocus />
            <div className="mt-4 flex gap-2">
              <Button variant="primary" disabled={confirm.length < 4} onClick={save}>
                Create profile
              </Button>
              <Button variant="ghost" onClick={() => (setConfirm(""), setStage("pin"))}>
                Back
              </Button>
            </div>
          </div>
        )}
        <p className="mt-6 text-[12px] text-ink-3">Your profile and PIN stay on this PC. The PIN locks the app window; it isn't a password for any account.</p>
      </div>
    </>
  );
}
