// Thin re-export barrel for roles 11–20 (implemented in pixel-roles-3.js and pixel-roles-4.js).
import { ROLE_FACTORIES_3, ROLE_IDS_3 } from "./pixel-roles-3.js";
import { ROLE_FACTORIES_4, ROLE_IDS_4 } from "./pixel-roles-4.js";

export const ROLE_FACTORIES_B = { ...ROLE_FACTORIES_3, ...ROLE_FACTORIES_4 };
export const ROLE_IDS_B = Object.freeze([...ROLE_IDS_3, ...ROLE_IDS_4]);
export const ROLES_B = {};
for (const id of ROLE_IDS_B) {
  Object.defineProperty(ROLES_B, id, {
    enumerable: true,
    configurable: true,
    get() {
      const sprite = ROLE_FACTORIES_B[id]();
      Object.defineProperty(ROLES_B, id, { value: sprite, enumerable: true, writable: true, configurable: true });
      return sprite;
    },
  });
}
