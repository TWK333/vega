import { createVaporApp } from "vue";
import App from "./App.vue";
import { initTheme } from "./theme.js";
import "./style.css";
initTheme();
createVaporApp(App).mount("#app");
