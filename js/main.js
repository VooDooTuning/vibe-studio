import { AudioEngine } from './audio-engine.js?v=2.10.0';
import { VisualEngine } from './visuals.js?v=2.10.0';
import { MidiVisualizer } from './midi-viz.js?v=2.10.0';
import { AetherRelay } from './relay.js?v=2.10.0';
import { DawEditor } from './daw-editor.js?v=2.10.0';
import { Tooltips, UI } from './ui.js?v=2.10.0';

// =========================================================================
// 10. CROSS-MODULE HOOKS & BOOT SEQUENCE
// =========================================================================
AudioEngine.setHooks({
  onAutoVj: () => VisualEngine.mutateProcedural(true),
  onBarChange: () => UI.updateArrangementHUD(),
  onEvolution: () => UI.syncUI(),
  onRemotePause: () => {
    UI.updatePlayBtn(false);
    UI.toast('Paused (another tab started)');
  }
});

VisualEngine.setHooks({
  onSyncUI: () => UI.syncUI(),
  onToast: (msg) => UI.toast(msg)
});

MidiVisualizer.setHooks({
  isPlaying: () => AudioEngine.isPlaying(),
  getClockTime: () => AudioEngine.getClockTime(),
  syncParams: () => AudioEngine.syncParams(),
  onSyncUI: () => UI.syncUI()
});

DawEditor.setHooks({
  onToast: (msg) => UI.toast(msg),
  onOpenDawTab: () => UI.openTab('daw'),
  onStateMutated: () => {
    const ed = document.getElementById('jsonEditor');
    if (ed && document.activeElement !== ed) {
      // Keep JSON tab synced when DIY notes are edited
      UI.syncUI();
    }
  }
});

AetherRelay.setHooks({
  onApplyVibe: (vibe) => UI.applyVibeObject(vibe),
  onSyncUI: () => UI.syncUI(),
  onUpdatePlayBtn: (playing) => UI.updatePlayBtn(playing),
  onUpdateArrangement: () => UI.updateArrangementHUD(),
  onToast: (msg) => UI.toast(msg),
  onStatusChange: (st) => {
    const topDot = document.getElementById('mcpStatusDot');
    const modDot = document.getElementById('mcpModalDot');
    const lbl = document.getElementById('mcpBridgeStatus');
    if (st.mcpEnabled && st.status === 'connected') {
      if (topDot) topDot.className = 'w-2 h-2 rounded-full bg-cyan-400 animate-pulse';
      if (modDot) modDot.className = 'w-2 h-2 rounded-full bg-cyan-400 animate-pulse';
      if (lbl) lbl.textContent = st.lastToolCall ? `AI Driving (${st.lastToolCall.tool})` : 'Live — Ready for AI';
    } else if (st.mcpEnabled && st.status === 'connecting') {
      if (topDot) topDot.className = 'w-2 h-2 rounded-full bg-amber-400 animate-pulse';
      if (modDot) modDot.className = 'w-2 h-2 rounded-full bg-amber-400 animate-pulse';
      if (lbl) lbl.textContent = st.error || 'Connecting...';
    } else if (st.status === 'error') {
      if (topDot) topDot.className = 'w-2 h-2 rounded-full bg-rose-400';
      if (modDot) modDot.className = 'w-2 h-2 rounded-full bg-rose-400';
      if (lbl) lbl.textContent = st.error || 'Relay Error';
    } else {
      if (topDot) topDot.className = 'w-2 h-2 rounded-full bg-emerald-400';
      if (modDot) modDot.className = 'w-2 h-2 rounded-full bg-slate-500';
      if (lbl) lbl.textContent = 'Bridge Off (toggle Live to pair)';
    }
  }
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
