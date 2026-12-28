import { AudioEngine } from './audio-engine.js?v=2.12.1';
import { VisualEngine } from './visuals.js?v=2.12.1';
import { MidiVisualizer } from './midi-viz.js?v=2.12.1';
import { AetherRelay } from './relay.js?v=2.12.1';
import { DawEditor } from './daw-editor.js?v=2.12.1';
import { Tooltips, UI } from './ui.js?v=2.12.1';

// =========================================================================
// 10. CROSS-MODULE HOOKS & BOOT SEQUENCE
// =========================================================================
AudioEngine.setHooks({
  onAutoVj: () => VisualEngine.mutateProcedural(true),
  onBarChange: () => {
    UI.updateArrangementHUD();
    AetherRelay.broadcastGuestSync();
  },
  onEvolution: () => {
    UI.syncUI();
    AetherRelay.broadcastGuestSync();
  },
  onFadeTick: (stem, vol, done) => {
    const volIn = document.querySelector(`[data-vol="${stem}"]`);
    if (volIn) volIn.value = vol;
    if (done) UI.syncUI();
  },
  onRecordChange: (recState, result) => {
    UI.handleRecordChange(recState, result);
  },
  onRemotePause: () => {
    UI.updatePlayBtn(false);
    UI.toast('Paused (another tab started)');
  }
});

VisualEngine.setHooks({
  onSyncUI: () => { UI.syncUI(); AetherRelay.broadcastGuestSync(); },
  onToast: (msg) => UI.toast(msg)
});

MidiVisualizer.setHooks({
  isPlaying: () => AudioEngine.isPlaying(),
  getClockTime: () => AudioEngine.getClockTime(),
  syncParams: () => AudioEngine.syncParams(),
  onSyncUI: () => { UI.syncUI(); AetherRelay.broadcastGuestSync(); }
});

DawEditor.setHooks({
  onToast: (msg) => UI.toast(msg),
  onOpenDawTab: () => UI.openTab('daw'),
  onStateMutated: () => {
    const ed = document.getElementById('jsonEditor');
    if (ed && document.activeElement !== ed) {
      UI.syncUI();
    }
    AetherRelay.broadcastGuestSync();
  }
});

AetherRelay.setHooks({
  onApplyVibe: (vibe) => UI.applyVibeObject(vibe),
  onSyncUI: () => UI.syncUI(),
  onUpdatePlayBtn: (playing) => UI.updatePlayBtn(playing),
  onUpdateArrangement: () => UI.updateArrangementHUD(),
  onToast: (msg) => UI.toast(msg),
  onGuestSync: (payload) => UI.handleGuestSync(payload),
  onStatusChange: (st) => UI.updateRelayStatus(st)
});

function boot() {
  try {
    VisualEngine.init();
    MidiVisualizer.init();
    DawEditor.init();
    Tooltips.init();
    UI.init();
    AetherRelay.init();
    window.__aetherBooted = true;
  } catch (err) {
    window.__showAetherError('Boot failed: ' + err.message, 0);
  }
}

if (document.readyState === 'loading') {
  window.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
