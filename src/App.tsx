import { useState } from "react";
import { useChamber } from "./useChamber";
import { StatusBar } from "./components/StatusBar";
import { NoticeBar } from "./components/NoticeBar";
import { KeySettings } from "./components/KeySettings";
import { Intake } from "./screens/Intake";
import { Live } from "./screens/Live";
import { Debrief } from "./screens/Debrief";
import { VoiceChat } from "./screens/VoiceChat";

export default function App() {
  const chamber = useChamber();
  const [voiceChatOpen, setVoiceChatOpen] = useState(false);

  const runNoticeAction = () => {
    const action = chamber.notice?.action;
    if (action === "open-key-settings") {
      chamber.setSettingsOpen(true);
      chamber.clearNotice();
      return;
    }
    if (action === "retry") {
      chamber.retry();
      return;
    }
    if (action === "restart") {
      chamber.restart();
      return;
    }
    chamber.clearNotice();
    const box = document.getElementById("answer") as HTMLTextAreaElement | null;
    box?.focus();
  };

  return (
    <div className="min-h-dvh" data-pressure={chamber.pressure}>
      <StatusBar
        stage={chamber.stage}
        mode={chamber.mode}
        onMode={chamber.setMode}
        voiceOn={chamber.voiceOn}
        onVoice={chamber.setVoiceOn}
        onSettings={() => chamber.setSettingsOpen(true)}
        lockMode={chamber.stage !== "intake"}
        voiceChatOpen={voiceChatOpen}
        onVoiceChat={setVoiceChatOpen}
      />

      {voiceChatOpen ? (
        <VoiceChat onBack={() => setVoiceChatOpen(false)} />
      ) : (
        <>
          {chamber.notice ? (
            <NoticeBar
              notice={chamber.notice}
              onAction={runNoticeAction}
              onDismiss={chamber.clearNotice}
            />
          ) : null}

          <main>
            {chamber.stage === "intake" ? (
              <Intake chamber={chamber} />
            ) : chamber.stage === "live" ? (
              <Live chamber={chamber} />
            ) : (
              <Debrief chamber={chamber} />
            )}
          </main>

          {chamber.settingsOpen ? (
            <KeySettings onClose={() => chamber.setSettingsOpen(false)} />
          ) : null}
        </>
      )}
    </div>
  );
}
