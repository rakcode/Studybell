import { useState } from "react";
import type { ImportResult } from "../lib/api";
import { useApp } from "../lib/store";
import { copyPrompt, pickAndImport, saveBundled } from "../lib/actions";
import { Button, Eyebrow } from "../components/ui";
import { ImportReport, ReminderFields } from "./Settings";
import { ProfileSetup } from "../components/Lock";
import { Mascot } from "../components/Mascot";

export function FirstRun() {
  const { refresh, toast, settings, saveSettings, view, lock, refreshLock, go } = useApp();
  const [result, setResult] = useState<ImportResult | null>(null);
  const [step, setStep] = useState<"profile" | "import" | "reminder">(() => (!lock?.profile ? "profile" : view ? "reminder" : "import"));

  const doImport = async () => {
    try {
      const r = await pickAndImport();
      if (!r) return;
      setResult(r);
      if (r.ok) setStep("reminder");
    } catch (e) {
      toast(String(e), "error");
    }
  };

  return (
    <div className="grid min-h-full place-items-center px-8 py-16">
      <div className="rise w-full max-w-[520px]">
        {step === "profile" ? (
          <>
            <Eyebrow className="mb-4">Welcome to Studybell</Eyebrow>
            <ProfileSetup
              onDone={async () => {
                await refreshLock();
                setStep(view ? "reminder" : "import");
              }}
            />
          </>
        ) : step === "import" ? (
          <>
            <Mascot mood="curious" action="point" size={76} className="mb-6">
              {lock?.profile ? `Great, ${lock.profile.name}! ` : ""}Now, what do you want to learn?
            </Mascot>
            <h1 className="font-serif text-[30px] leading-tight font-semibold text-balance">Make your learning plan.</h1>
            <p className="mt-3 text-[14px] leading-relaxed text-ink-2">
              Build a week-by-week plan right here: add courses and chapters, and Studybell spreads them across the weeks for you. Already have a plan JSON? Import it.
            </p>
            <div className="mt-7 flex flex-wrap gap-2">
              <Button variant="primary" icon="plan" onClick={() => go({ name: "builder", mode: "new" })}>
                Build a plan
              </Button>
              <Button icon="upload" onClick={doImport}>
                Import plan JSON
              </Button>
              <Button icon="download" onClick={() => saveBundled("sample").then((ok) => ok && toast("Sample saved")).catch((e) => toast(String(e), "error"))}>
                Download sample
              </Button>
            </div>
            {result && <ImportReport r={result} onClose={() => setResult(null)} />}
            <div className="mt-10 rounded-xl border border-line bg-surface p-4">
              <div className="text-[13.5px] font-medium">No plan yet?</div>
              <p className="mt-1 text-[13px] text-ink-2">Copy a ready-made prompt (with the schema included), paste it into any chat assistant, describe what you want to learn, and import the JSON it gives you.</p>
              <Button className="mt-3" icon="copy" onClick={() => copyPrompt().then(() => toast("Prompt copied")).catch((e) => toast(String(e), "error"))}>
                Copy LLM prompt
              </Button>
            </div>
          </>
        ) : (
          <>
            <Mascot mood="cheer" size={76} className="mb-6">
              {result?.title ?? view?.title} is ready! When should I ring the bell?
            </Mascot>
            <h1 className="font-serif text-[30px] leading-tight font-semibold">Pick your study time.</h1>
            <p className="mt-3 mb-6 text-[14px] text-ink-2">A small reminder pops up at this time with your next chapter. You can change it any time in Settings.</p>
            {result && result.warnings.length > 0 && <ImportReport r={result} onClose={() => setResult({ ...result, warnings: [] })} />}
            {settings && (
              <div className="mt-4 rounded-xl border border-line bg-surface p-4">
                <ReminderFields r={settings.reminder} set={(p) => saveSettings({ ...settings, reminder: { ...settings.reminder, ...p } })} />
              </div>
            )}
            <Button
              variant="primary"
              className="mt-6"
              onClick={async () => {
                if (settings) await saveSettings({ ...settings, onboarded: true });
                await refresh();
              }}
            >
              Start learning
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
