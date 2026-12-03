import { createVaporApp } from "vue";
import App from "./App.vue";
import { initTheme } from "./theme.js";
import { initImageRetry } from "./image-retry.js";
import "./style.css";
initTheme();
initImageRetry();
createVaporApp(App).mount("#app");
