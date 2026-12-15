// ==========================================================
// main.js · La "lógica" de la web: lo que hace cosas.
// ==========================================================

// Saludo según la hora del día
const saludo = document.getElementById("saludo");
const hora = new Date().getHours();

if (hora < 14) {
  saludo.textContent = "Buenos días 👋";
} else if (hora < 21) {
  saludo.textContent = "Buenas tardes 👋";
} else {
  saludo.textContent = "Buenas noches 👋";
}
