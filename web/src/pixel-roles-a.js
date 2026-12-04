// Thin re-export barrel for roles 1–10 (implemented in pixel-roles-1.js and pixel-roles-2.js).
import { ROLE_FACTORIES_1, ROLE_IDS_1 } from "./pixel-roles-1.js";
import { ROLE_FACTORIES_2, ROLE_IDS_2 } from "./pixel-roles-2.js";

export const ROLE_FACTORIES_A = { ...ROLE_FACTORIES_1, ...ROLE_FACTORIES_2 };
export const ROLE_IDS_A = Object.freeze([...ROLE_IDS_1, ...ROLE_IDS_2]);
export const ROLES_A = {};
for (const id of ROLE_IDS_A) {
  Object.defineProperty(ROLES_A, id, {
    enumerable: true,
    configurable: true,
    get() {
      const sprite = ROLE_FACTORIES_A[id]();
      Object.defineProperty(ROLES_A, id, { value: sprite, enumerable: true, writable: true, configurable: true });
      return sprite;
    },
  });
}
