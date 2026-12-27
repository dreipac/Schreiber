/**
 * "Gitternetzlinien anzeigen" wie in Word: Zellseiten ohne Rahmen erscheinen am Bildschirm gestrichelt. Eine Einstellung
 * der Ansicht (nicht des Dokuments), sie bleibt über den Neustart erhalten.
 */
const KEY = "schreiber.gridlines";

export const gridlinesShown = () => typeof localStorage === "undefined" || localStorage.getItem(KEY) !== "off";

export function setGridlines(shown: boolean): void {
  localStorage.setItem(KEY, shown ? "on" : "off");
  document.body.classList.toggle("hide-gridlines", !shown);
}

if (typeof document !== "undefined") document.body.classList.toggle("hide-gridlines", !gridlinesShown());
