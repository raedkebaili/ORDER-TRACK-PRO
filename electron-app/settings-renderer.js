// =============================================================================
// OrderTrack Pro - Settings Window Renderer Logic (vanilla JS, no framework)
// =============================================================================

const radioHost = document.getElementById("radio-host");
const radioClient = document.getElementById("radio-client");
const optHost = document.getElementById("opt-host");
const optClient = document.getElementById("opt-client");
const fieldUrl = document.getElementById("field-url");
const serverUrlInput = document.getElementById("server-url");
const errorBox = document.getElementById("error");
const successBox = document.getElementById("success");
const btnSave = document.getElementById("btn-save");
const btnCancel = document.getElementById("btn-cancel");

function updateSelection() {
  const isClient = radioClient.checked;
  optHost.classList.toggle("selected", !isClient);
  optClient.classList.toggle("selected", isClient);
  fieldUrl.classList.toggle("visible", isClient);
}

optHost.addEventListener("click", () => { radioHost.checked = true; updateSelection(); });
optClient.addEventListener("click", (e) => {
  if (e.target.tagName !== "INPUT" || e.target.type === "radio") radioClient.checked = true;
  updateSelection();
});
radioHost.addEventListener("change", updateSelection);
radioClient.addEventListener("change", updateSelection);

async function init() {
  const cfg = await window.settingsAPI.getConfig();
  if (cfg.mode === "client") {
    radioClient.checked = true;
    serverUrlInput.value = cfg.serverUrl || "";
  } else {
    radioHost.checked = true;
    serverUrlInput.placeholder = cfg.localUrl || serverUrlInput.placeholder;
  }
  updateSelection();
}

btnCancel.addEventListener("click", () => window.close());

btnSave.addEventListener("click", async () => {
  errorBox.style.display = "none";
  successBox.style.display = "none";
  btnSave.disabled = true;
  btnSave.textContent = "Enregistrement...";

  const mode = radioClient.checked ? "client" : "host";
  const serverUrl = serverUrlInput.value.trim();

  const result = await window.settingsAPI.saveConfig({ mode, serverUrl });
  if (!result.ok) {
    errorBox.textContent = result.error || "Erreur inconnue";
    errorBox.style.display = "block";
    btnSave.disabled = false;
    btnSave.textContent = "Enregistrer & Redémarrer";
    return;
  }

  successBox.textContent = "Configuration enregistrée. Redémarrage...";
  successBox.style.display = "block";
  setTimeout(() => window.settingsAPI.restart(), 900);
});

init();
