// Smooth Vector Chibi Props (50+ whimsical props) & Continuous 60fps Particle FX Engine
// for Canvas 2D rendering in 64×64 logical space.

const INK = "#251f3b";

function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

function drawStar(ctx, cx, cy, outerR, innerR, points = 5) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = (i * Math.PI) / points - Math.PI / 2;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function drawHeart(ctx, cx, cy, s) {
  ctx.beginPath();
  ctx.moveTo(cx, cy + s * 0.85);
  ctx.bezierCurveTo(cx - s * 1.4, cy - s * 0.1, cx - s * 1.0, cy - s * 1.15, cx, cy - s * 0.35);
  ctx.bezierCurveTo(cx + s * 1.0, cy - s * 1.15, cx + s * 1.4, cy - s * 0.1, cx, cy + s * 0.85);
  ctx.closePath();
}

function fillStroke(ctx, fill, lw = 1.4, stroke = INK) {
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (lw > 0 && stroke) { ctx.lineWidth = lw; ctx.strokeStyle = stroke; ctx.lineJoin = "round"; ctx.lineCap = "round"; ctx.stroke(); }
}

/** Draw one whimsical vector chibi prop centered around (0, 0) in local prop space. */
export function drawChibiProp(ctx, name, pal, timeSec = 0) {
  if (!name) return;
  const A = pal.A || "#3878fb";
  const a = pal.a || "#7aa9ff";
  const d = pal.d || "#1e4db3";

  switch (name) {
    case "laptop":
    case "laptopGreen":
    case "laptopFire":
    case "laptopBsod": {
      const scr = name === "laptopGreen" ? "#2ad176" : name === "laptopFire" ? "#ff7b24" : name === "laptopBsod" ? "#2684ff" : "#38d9f5";
      roundRectPath(ctx, -9.5, -6, 19, 11.5, 2.2);
      fillStroke(ctx, "#526078", 1.4);
      roundRectPath(ctx, -7.8, -4.4, 15.6, 8.2, 1.2);
      ctx.fillStyle = scr; ctx.fill();
      // Screen content
      ctx.fillStyle = "rgba(255,255,255,0.88)";
      if (name === "laptopFire") {
        ctx.fillStyle = "#fff3a6";
        ctx.beginPath(); ctx.arc(0, 0, 3.2, 0, Math.PI * 2); ctx.fill();
      } else if (name === "laptopBsod") {
        ctx.fillRect(-5.5, -2.5, 2, 2); ctx.fillRect(-1.5, -2.5, 2, 2);
        ctx.fillRect(-5.5, 1.2, 9, 1.2);
      } else {
        ctx.fillRect(-6, -2.6, 5, 1.2); ctx.fillRect(-6, -0.4, 9, 1.2); ctx.fillRect(-6, 1.8, 6.5, 1.2);
      }
      // Keyboard base
      roundRectPath(ctx, -11, 5, 22, 2.8, 1.2);
      fillStroke(ctx, "#8c9db5", 1.3);
      break;
    }
    case "marshmallow": {
      ctx.beginPath(); ctx.moveTo(-7, 6); ctx.lineTo(3, -3);
      ctx.lineWidth = 2.4; ctx.strokeStyle = INK; ctx.lineCap = "round"; ctx.stroke();
      ctx.lineWidth = 1.2; ctx.strokeStyle = "#b07240"; ctx.stroke();
      roundRectPath(ctx, 1, -6.5, 6.5, 5.5, 2.2);
      fillStroke(ctx, "#fffaf0", 1.3);
      ctx.fillStyle = "#e3a668";
      ctx.fillRect(3.5, -5.5, 3, 2);
      break;
    }
    case "coffee":
    case "espresso": {
      const s = name === "espresso" ? 0.78 : 1;
      ctx.save(); ctx.scale(s, s);
      // Handle
      ctx.beginPath(); ctx.arc(5.2, 0, 2.8, -Math.PI * 0.5, Math.PI * 0.5);
      ctx.lineWidth = 2.6; ctx.strokeStyle = INK; ctx.stroke();
      ctx.lineWidth = 1.2; ctx.strokeStyle = "#ffffff"; ctx.stroke();
      // Mug
      roundRectPath(ctx, -5, -4.5, 10, 9.5, 2);
      fillStroke(ctx, "#ffffff", 1.4);
      ctx.fillStyle = "#7a472a";
      ctx.beginPath(); ctx.ellipse(0, -3.8, 3.8, 1.3, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = A;
      ctx.fillRect(-4.2, -0.5, 8.4, 2.6);
      ctx.restore();
      break;
    }
    case "duck": {
      // Adorable rubber ducky
      ctx.beginPath(); ctx.ellipse(0, 2.2, 6.5, 4.4, 0, 0, Math.PI * 2);
      fillStroke(ctx, "#ffd33d", 1.4);
      ctx.beginPath(); ctx.arc(-2.5, -2.8, 4.2, 0, Math.PI * 2);
      fillStroke(ctx, "#ffd33d", 1.4);
      // Beak
      ctx.beginPath(); ctx.ellipse(-6.8, -2.2, 2.4, 1.3, 0, 0, Math.PI * 2);
      fillStroke(ctx, "#ff7e29", 1.2);
      // Eye
      ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(-3.6, -3.5, 0.9, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(-3.9, -3.8, 0.35, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case "extinguisher": {
      roundRectPath(ctx, -4.2, -5.5, 8.4, 12.5, 3);
      fillStroke(ctx, "#f03e4d", 1.4);
      ctx.fillStyle = "#fff"; ctx.fillRect(-2.5, -1.5, 5, 3);
      roundRectPath(ctx, -2, -8, 4, 2.8, 1);
      fillStroke(ctx, "#526078", 1.2);
      ctx.beginPath(); ctx.moveTo(2, -7); ctx.lineTo(6.5, -5.5);
      ctx.lineWidth = 2; ctx.strokeStyle = INK; ctx.stroke();
      break;
    }
    case "clipboard":
    case "chartScroll": {
      roundRectPath(ctx, -6, -7.5, 12, 15, 2);
      fillStroke(ctx, name === "chartScroll" ? "#fff9e6" : "#d9a36a", 1.4);
      roundRectPath(ctx, -4.6, -5.5, 9.2, 11.4, 1);
      ctx.fillStyle = "#ffffff"; ctx.fill();
      ctx.strokeStyle = name === "chartScroll" ? "#3878fb" : "#8c9db5";
      ctx.lineWidth = 1.1;
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        const yy = -3.2 + i * 2.5;
        ctx.moveTo(-3.2, yy);
        ctx.quadraticCurveTo(-1, yy - 1.2, 1, yy + 0.8);
        ctx.quadraticCurveTo(2.5, yy - 0.8, 3.4, yy);
        ctx.stroke();
      }
      break;
    }
    case "giantPill": {
      ctx.save(); ctx.rotate(-0.35);
      roundRectPath(ctx, -9, -4.5, 18, 9, 4.5);
      fillStroke(ctx, "#ffffff", 1.5);
      ctx.save(); ctx.clip();
      ctx.fillStyle = "#ff5b84"; ctx.fillRect(-9, -4.5, 9, 9);
      ctx.fillStyle = "#38d9f5"; ctx.fillRect(0, -4.5, 9, 9);
      ctx.fillStyle = "rgba(255,255,255,0.45)";
      roundRectPath(ctx, -6.5, -3.2, 13, 2, 1); ctx.fill();
      ctx.restore();
      roundRectPath(ctx, -9, -4.5, 18, 9, 4.5);
      fillStroke(ctx, null, 1.5);
      ctx.restore();
      break;
    }
    case "defib": {
      for (const sx of [-5.5, 5.5]) {
        roundRectPath(ctx, sx - 3.6, -3.8, 7.2, 7.6, 2);
        fillStroke(ctx, "#526078", 1.3);
        roundRectPath(ctx, sx - 2.2, -2.2, 4.4, 4.4, 1);
        ctx.fillStyle = "#38e8ff"; ctx.fill();
      }
      break;
    }
    case "ivStand": {
      ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(0, 11);
      ctx.lineWidth = 2.6; ctx.strokeStyle = INK; ctx.stroke();
      ctx.lineWidth = 1.2; ctx.strokeStyle = "#cbd5e1"; ctx.stroke();
      roundRectPath(ctx, -4, -10.5, 8, 8.5, 2.5);
      fillStroke(ctx, "#e8fff3", 1.3);
      roundRectPath(ctx, -3, -6.5, 6, 3.8, 1);
      ctx.fillStyle = "#2ad176"; ctx.fill();
      break;
    }
    case "wok": {
      ctx.beginPath(); ctx.moveTo(-11, -1); ctx.lineTo(-5, 0);
      ctx.lineWidth = 3.2; ctx.strokeStyle = INK; ctx.lineCap = "round"; ctx.stroke();
      ctx.lineWidth = 1.6; ctx.strokeStyle = "#8f5630"; ctx.stroke();
      ctx.beginPath(); ctx.arc(2, -1, 7.5, 0, Math.PI); ctx.closePath();
      fillStroke(ctx, "#3d485c", 1.5);
      ctx.fillStyle = "#ffc83d";
      ctx.beginPath(); ctx.ellipse(2, -1, 5.5, 1.8, 0, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case "plate": {
      ctx.beginPath(); ctx.ellipse(0, 2, 10, 3.6, 0, 0, Math.PI * 2);
      fillStroke(ctx, "#ffffff", 1.4);
      ctx.beginPath(); ctx.arc(0, 0, 6.2, Math.PI, 0); ctx.closePath();
      fillStroke(ctx, "#ffc83d", 1.4);
      ctx.fillStyle = "#fff5b8";
      ctx.beginPath(); ctx.arc(-2, -2.4, 1.5, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case "lid": {
      ctx.beginPath(); ctx.arc(0, 2, 8.5, Math.PI, 0); ctx.closePath();
      fillStroke(ctx, "#e2e8f0", 1.4);
      ctx.beginPath(); ctx.arc(0, -7, 1.8, 0, Math.PI * 2);
      fillStroke(ctx, "#ffc83d", 1.2);
      break;
    }
    case "knife": {
      roundRectPath(ctx, -8.5, -1.8, 5, 3.2, 1);
      fillStroke(ctx, "#7d4b2d", 1.3);
      ctx.beginPath(); ctx.moveTo(-3.5, -2.5); ctx.lineTo(8.5, -2.5); ctx.quadraticCurveTo(9, 2.5, 3, 3); ctx.lineTo(-3.5, 3); ctx.closePath();
      fillStroke(ctx, "#e6eef8", 1.4);
      break;
    }
    case "radishDuck": {
      ctx.beginPath(); ctx.ellipse(0, 1.5, 5.5, 4, 0, 0, Math.PI * 2);
      fillStroke(ctx, "#fff5eb", 1.3);
      ctx.beginPath(); ctx.arc(-2, -3, 3.4, 0, Math.PI * 2);
      fillStroke(ctx, "#fff5eb", 1.3);
      ctx.beginPath(); ctx.ellipse(3, -3.5, 2.5, 1.4, -0.4, 0, Math.PI * 2);
      fillStroke(ctx, "#2ad176", 1.2);
      ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(-3, -3.5, 0.8, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case "cat":
    case "catBox": {
      if (name === "catBox") {
        roundRectPath(ctx, -7.5, -1, 15, 9.5, 1.8);
        fillStroke(ctx, "#dca66e", 1.4);
        ctx.fillStyle = "#b87d46"; ctx.fillRect(-7.5, 2.5, 15, 2);
      }
      const cy = name === "catBox" ? -3.5 : 0;
      // Cute peeking chibi cat head
      ctx.beginPath();
      ctx.moveTo(-4.8, cy - 1); ctx.lineTo(-5.2, cy - 6.2); ctx.lineTo(-1.2, cy - 3.6);
      ctx.lineTo(1.2, cy - 3.6); ctx.lineTo(5.2, cy - 6.2); ctx.lineTo(4.8, cy - 1);
      ctx.arc(0, cy + 0.5, 5.2, 0, Math.PI); ctx.closePath();
      fillStroke(ctx, "#fff7ee", 1.4);
      ctx.fillStyle = "#ff9eb0";
      ctx.beginPath(); ctx.arc(-2.8, cy + 1.5, 1.1, 0, Math.PI * 2); ctx.arc(2.8, cy + 1.5, 1.1, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = INK;
      ctx.beginPath(); ctx.arc(-2.1, cy - 0.2, 0.9, 0, Math.PI * 2); ctx.arc(2.1, cy - 0.2, 0.9, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case "palette": {
      ctx.beginPath(); ctx.ellipse(0, 0, 7.5, 5.8, -0.2, 0, Math.PI * 2);
      fillStroke(ctx, "#e3b278", 1.4);
      const dots = [[-3.5, -1.5, "#f44353"], [0, -2.5, "#ffc83d"], [3.5, -1, "#26d9f2"], [2.5, 2, "#f557a8"], [-2, 2.2, "#2ad176"]];
      for (const [dx, dy, c] of dots) { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(dx, dy, 1.35, 0, Math.PI * 2); ctx.fill(); }
      break;
    }
    case "brush": {
      ctx.save(); ctx.rotate(-0.55);
      roundRectPath(ctx, -1.2, -4, 2.4, 12, 1);
      fillStroke(ctx, "#a86838", 1.2);
      ctx.beginPath(); ctx.moveTo(-2.2, -4); ctx.quadraticCurveTo(0, -10.5, 2.2, -4); ctx.closePath();
      fillStroke(ctx, "#f557a8", 1.2);
      ctx.restore();
      break;
    }
    case "derpyCanvas": {
      roundRectPath(ctx, -8.5, -7.5, 17, 14, 1.8);
      fillStroke(ctx, "#d9a36a", 1.4);
      roundRectPath(ctx, -7, -6, 14, 11, 1);
      ctx.fillStyle = "#ffffff"; ctx.fill();
      // Hilarious derpy smiley stick-figure drawing
      ctx.strokeStyle = "#f44353"; ctx.lineWidth = 1.3;
      ctx.beginPath(); ctx.arc(0, -1.8, 3.2, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = INK;
      ctx.beginPath(); ctx.arc(-1.2, -2.4, 0.7, 0, Math.PI * 2); ctx.arc(1.5, -1.7, 0.7, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(0, -0.6, 1.4, 0.1, Math.PI - 0.1); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, 1.4); ctx.lineTo(0, 4.2); ctx.moveTo(-2.5, 2.5); ctx.lineTo(2.5, 2.5); ctx.stroke();
      break;
    }
    case "flask":
    case "flaskPurple": {
      const liq = name === "flaskPurple" ? "#a862f7" : "#2ad176";
      ctx.beginPath(); ctx.moveTo(-2.2, -8); ctx.lineTo(-2.2, -3.5); ctx.lineTo(-6.5, 5.5);
      ctx.quadraticCurveTo(-6.8, 7.5, -4.5, 7.5); ctx.lineTo(4.5, 7.5);
      ctx.quadraticCurveTo(6.8, 7.5, 6.5, 5.5); ctx.lineTo(2.2, -3.5); ctx.lineTo(2.2, -8); ctx.closePath();
      fillStroke(ctx, "#edf6ff", 1.4);
      ctx.beginPath(); ctx.moveTo(-4.6, 1.5); ctx.lineTo(-5.8, 5.5); ctx.lineTo(5.8, 5.5); ctx.lineTo(4.6, 1.5); ctx.closePath();
      ctx.fillStyle = liq; ctx.fill();
      break;
    }
    case "mushroom": {
      roundRectPath(ctx, -3.2, -1, 6.4, 8, 2.2);
      fillStroke(ctx, "#fff4e0", 1.4);
      ctx.beginPath(); ctx.arc(0, 0, 8.2, Math.PI, 0); ctx.closePath();
      fillStroke(ctx, "#f557a8", 1.4);
      ctx.fillStyle = "#fff";
      ctx.beginPath(); ctx.arc(-3.5, -3.5, 1.6, 0, Math.PI * 2); ctx.arc(3, -4.5, 1.3, 0, Math.PI * 2); ctx.arc(0.5, -1.8, 1.1, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case "atomCrown": {
      ctx.strokeStyle = "#26d9f2"; ctx.lineWidth = 1.4;
      for (let i = 0; i < 3; i++) {
        ctx.save(); ctx.rotate(i * (Math.PI / 3) + timeSec * 1.4);
        ctx.beginPath(); ctx.ellipse(0, 0, 9.5, 3.2, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      }
      ctx.beginPath(); ctx.arc(0, 0, 2.4, 0, Math.PI * 2);
      fillStroke(ctx, "#ffc83d", 1.2);
      break;
    }
    case "fishingRod": {
      ctx.beginPath(); ctx.moveTo(-5, 6); ctx.quadraticCurveTo(0, -6, 9, -8);
      ctx.lineWidth = 2.4; ctx.strokeStyle = INK; ctx.stroke();
      ctx.lineWidth = 1.2; ctx.strokeStyle = "#c98b52"; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(9, -8); ctx.quadraticCurveTo(10, -2, 8, 3);
      ctx.lineWidth = 1; ctx.strokeStyle = "#aef4ff"; ctx.stroke();
      drawStar(ctx, 8, 4.5, 3.6, 1.6, 5);
      fillStroke(ctx, "#ffc83d", 1.1);
      break;
    }
    case "alien": {
      ctx.beginPath(); ctx.ellipse(0, 0, 5.5, 6.2, 0, 0, Math.PI * 2);
      fillStroke(ctx, "#46e088", 1.4);
      // Antennae
      ctx.beginPath(); ctx.moveTo(-2.5, -5.5); ctx.lineTo(-4.5, -9); ctx.moveTo(2.5, -5.5); ctx.lineTo(4.5, -9);
      ctx.lineWidth = 1.4; ctx.strokeStyle = INK; ctx.stroke();
      ctx.beginPath(); ctx.arc(-4.5, -9.2, 1.5, 0, Math.PI * 2); ctx.arc(4.5, -9.2, 1.5, 0, Math.PI * 2);
      fillStroke(ctx, "#ffc83d", 1.1);
      // Big cute alien eyes
      ctx.fillStyle = INK;
      ctx.beginPath(); ctx.ellipse(-2.2, -0.5, 1.4, 2, -0.2, 0, Math.PI * 2); ctx.ellipse(2.2, -0.5, 1.4, 2, 0.2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.beginPath(); ctx.arc(-2.5, -1.2, 0.55, 0, Math.PI * 2); ctx.arc(1.9, -1.2, 0.55, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case "ufo": {
      ctx.beginPath(); ctx.arc(0, -1.5, 5, Math.PI, 0); ctx.closePath();
      fillStroke(ctx, "#aef4ff", 1.3);
      ctx.beginPath(); ctx.ellipse(0, 0, 9.5, 3.4, 0, 0, Math.PI * 2);
      fillStroke(ctx, "#8c9db5", 1.4);
      for (const lx of [-5, 0, 5]) {
        ctx.fillStyle = "#ffc83d"; ctx.beginPath(); ctx.arc(lx, 0.3, 1.2, 0, Math.PI * 2); ctx.fill();
      }
      break;
    }
    case "flag": {
      ctx.beginPath(); ctx.moveTo(-2, -10); ctx.lineTo(-2, 9);
      ctx.lineWidth = 2.4; ctx.strokeStyle = INK; ctx.stroke();
      ctx.lineWidth = 1.2; ctx.strokeStyle = "#cbd5e1"; ctx.stroke();
      roundRectPath(ctx, -1.5, -9.5, 10.5, 6.5, 1.2);
      fillStroke(ctx, A, 1.3);
      drawStar(ctx, 3.8, -6.2, 2.2, 1, 5);
      ctx.fillStyle = "#ffc83d"; ctx.fill();
      break;
    }
    case "catLatte": {
      roundRectPath(ctx, -5.5, -1, 11, 8, 2.2);
      fillStroke(ctx, "#ffffff", 1.4);
      ctx.fillStyle = A; ctx.fillRect(-4.7, 2, 9.4, 2.4);
      // 3D foamy cat head rising from latte!
      ctx.beginPath();
      ctx.moveTo(-4.2, -1); ctx.lineTo(-4.6, -6.4); ctx.lineTo(-1.2, -4);
      ctx.lineTo(1.2, -4); ctx.lineTo(4.6, -6.4); ctx.lineTo(4.2, -1); ctx.closePath();
      fillStroke(ctx, "#fff6eb", 1.3);
      ctx.fillStyle = INK;
      ctx.beginPath(); ctx.arc(-1.8, -2.2, 0.75, 0, Math.PI * 2); ctx.arc(1.8, -2.2, 0.75, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case "pitcher":
    case "kettle": {
      roundRectPath(ctx, -5, -5, 10, 10, 2.4);
      fillStroke(ctx, name === "kettle" ? "#526078" : "#cbd5e1", 1.4);
      ctx.beginPath(); ctx.moveTo(5, -1); ctx.quadraticCurveTo(9.5, -3.5, 9, -6);
      ctx.lineWidth = 2.4; ctx.strokeStyle = INK; ctx.stroke();
      ctx.lineWidth = 1.2; ctx.strokeStyle = "#99a9c2"; ctx.stroke();
      break;
    }
    case "grinder": {
      roundRectPath(ctx, -5, -3.5, 10, 9.5, 1.8);
      fillStroke(ctx, "#8f5630", 1.4);
      ctx.beginPath(); ctx.moveTo(0, -3.5); ctx.lineTo(0, -7); ctx.lineTo(4.5, -7);
      ctx.lineWidth = 2.4; ctx.strokeStyle = INK; ctx.stroke();
      ctx.lineWidth = 1.2; ctx.strokeStyle = "#cbd5e1"; ctx.stroke();
      break;
    }
    case "foamCloud":
    case "cloud": {
      ctx.beginPath();
      ctx.arc(-4.5, 1, 4.2, 0, Math.PI * 2);
      ctx.arc(0, -1.5, 5.4, 0, Math.PI * 2);
      ctx.arc(4.8, 1, 4.2, 0, Math.PI * 2);
      fillStroke(ctx, "#ffffff", 1.3);
      break;
    }
    case "magnifier": {
      ctx.beginPath(); ctx.moveTo(4, 4); ctx.lineTo(9.5, 9.5);
      ctx.lineWidth = 3.6; ctx.strokeStyle = INK; ctx.lineCap = "round"; ctx.stroke();
      ctx.lineWidth = 1.8; ctx.strokeStyle = "#8f5630"; ctx.stroke();
      ctx.beginPath(); ctx.arc(-1, -1, 6.8, 0, Math.PI * 2);
      fillStroke(ctx, "#aef4ff", 1.6);
      ctx.strokeStyle = "#ffc83d"; ctx.lineWidth = 1.4; ctx.stroke();
      ctx.fillStyle = "rgba(255,255,255,0.75)";
      ctx.beginPath(); ctx.ellipse(-3, -3, 2, 1, -0.6, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case "notebook":
    case "book": {
      roundRectPath(ctx, -6.5, -6, 13, 12, 1.8);
      fillStroke(ctx, name === "book" ? A : "#fff8e8", 1.4);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(-4.8, -4.4, 9.6, 8.8);
      ctx.beginPath(); ctx.moveTo(0, -5.5); ctx.lineTo(0, 5.5);
      ctx.lineWidth = 1.2; ctx.strokeStyle = INK; ctx.stroke();
      break;
    }
    case "pipe": {
      ctx.beginPath(); ctx.moveTo(-6, -1); ctx.quadraticCurveTo(0, 0, 3, 2.5);
      ctx.lineWidth = 2.6; ctx.strokeStyle = INK; ctx.stroke();
      ctx.lineWidth = 1.3; ctx.strokeStyle = "#7d4b2d"; ctx.stroke();
      roundRectPath(ctx, 2, -2.5, 4.8, 6, 1.8);
      fillStroke(ctx, "#8f5630", 1.3);
      break;
    }
    case "guitar": {
      ctx.save(); ctx.rotate(-0.55);
      // Neck
      roundRectPath(ctx, -1.5, -13, 3, 13, 1);
      fillStroke(ctx, "#d9a36a", 1.3);
      // Body
      ctx.beginPath(); ctx.ellipse(0, 4, 6.2, 7.2, 0, 0, Math.PI * 2);
      fillStroke(ctx, A, 1.5);
      ctx.beginPath(); ctx.arc(0, 3.5, 2.2, 0, Math.PI * 2);
      fillStroke(ctx, "#ffc83d", 1.1);
      ctx.restore();
      break;
    }
    case "mic": {
      roundRectPath(ctx, -1.4, 0, 2.8, 8, 1);
      fillStroke(ctx, "#526078", 1.3);
      ctx.beginPath(); ctx.arc(0, -2.5, 3.8, 0, Math.PI * 2);
      fillStroke(ctx, "#cbd5e1", 1.4);
      ctx.strokeStyle = INK; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-3.4, -2.5); ctx.lineTo(3.4, -2.5); ctx.stroke();
      break;
    }
    case "hose": {
      roundRectPath(ctx, -7, -2.4, 11, 4.8, 2);
      fillStroke(ctx, "#526078", 1.4);
      roundRectPath(ctx, 3, -3.2, 4.2, 6.4, 1.4);
      fillStroke(ctx, "#ffc83d", 1.3);
      break;
    }
    case "noodles": {
      ctx.beginPath(); ctx.moveTo(-7, -2); ctx.lineTo(7, -2); ctx.quadraticCurveTo(6.5, 6.5, 0, 6.5); ctx.quadraticCurveTo(-6.5, 6.5, -7, -2); ctx.closePath();
      fillStroke(ctx, "#f44353", 1.4);
      ctx.fillStyle = "#fff3a6";
      ctx.beginPath(); ctx.ellipse(0, -2.2, 5.5, 2, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#d9a36a"; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(2, -3); ctx.lineTo(8, -8); ctx.moveTo(3.5, -2.5); ctx.lineTo(9.5, -6.5); ctx.stroke();
      break;
    }
    case "ladder": {
      ctx.strokeStyle = INK; ctx.lineWidth = 3.2; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(-8, -24); ctx.lineTo(-8, 18); ctx.moveTo(8, -24); ctx.lineTo(8, 18); ctx.stroke();
      ctx.strokeStyle = "#cbd5e1"; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(-8, -24); ctx.lineTo(-8, 18); ctx.moveTo(8, -24); ctx.lineTo(8, 18); ctx.stroke();
      for (let y = -19; y <= 14; y += 6.5) {
        ctx.strokeStyle = INK; ctx.lineWidth = 2.8; ctx.beginPath(); ctx.moveTo(-8, y); ctx.lineTo(8, y); ctx.stroke();
        ctx.strokeStyle = "#e2e8f0"; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(-8, y); ctx.lineTo(8, y); ctx.stroke();
      }
      break;
    }
    case "snowman": {
      ctx.beginPath(); ctx.arc(0, 4, 6.2, 0, Math.PI * 2); fillStroke(ctx, "#ffffff", 1.4);
      ctx.beginPath(); ctx.arc(0, -3.5, 4.4, 0, Math.PI * 2); fillStroke(ctx, "#ffffff", 1.4);
      ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(-1.6, -4.2, 0.8, 0, Math.PI * 2); ctx.arc(1.6, -4.2, 0.8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#ff7e29"; ctx.beginPath(); ctx.moveTo(0, -3); ctx.lineTo(3.5, -2.2); ctx.lineTo(0, -1.6); ctx.closePath(); ctx.fill();
      break;
    }
    case "pointer": {
      ctx.beginPath(); ctx.moveTo(-7, 7); ctx.lineTo(7, -7);
      ctx.lineWidth = 2.6; ctx.strokeStyle = INK; ctx.lineCap = "round"; ctx.stroke();
      ctx.lineWidth = 1.3; ctx.strokeStyle = "#e3b278"; ctx.stroke();
      break;
    }
    case "paperCrane": {
      ctx.beginPath(); ctx.moveTo(-8, 1); ctx.lineTo(0, -5); ctx.lineTo(8, 0); ctx.lineTo(2, 4); ctx.lineTo(-4, 3); ctx.closePath();
      fillStroke(ctx, "#ffffff", 1.3);
      ctx.beginPath(); ctx.moveTo(0, -5); ctx.lineTo(1.5, 2.5); ctx.strokeStyle = "#cbd5e1"; ctx.lineWidth = 1; ctx.stroke();
      break;
    }
    case "starStamp": {
      drawStar(ctx, 0, 0, 7.2, 3.4, 5);
      fillStroke(ctx, "#ffc83d", 1.4);
      ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(-1.5, -1.5, 1.3, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case "chalk": {
      roundRectPath(ctx, -3.5, -1.4, 7, 2.8, 1);
      fillStroke(ctx, "#ffffff", 1.2);
      break;
    }
    case "wateringCan": {
      roundRectPath(ctx, -5.5, -3.5, 9.5, 7.8, 2);
      fillStroke(ctx, "#52a8ff", 1.4);
      ctx.beginPath(); ctx.moveTo(4, 1); ctx.lineTo(9.5, -3.5);
      ctx.lineWidth = 2.6; ctx.strokeStyle = INK; ctx.stroke();
      ctx.lineWidth = 1.4; ctx.strokeStyle = "#52a8ff"; ctx.stroke();
      break;
    }
    case "sunflower":
    case "flower":
    case "wiltFlower": {
      ctx.beginPath(); ctx.moveTo(0, 10); ctx.quadraticCurveTo(name === "wiltFlower" ? 4 : -1, 3, name === "wiltFlower" ? 4 : 0, -2);
      ctx.lineWidth = 2.8; ctx.strokeStyle = INK; ctx.stroke();
      ctx.lineWidth = 1.5; ctx.strokeStyle = "#2ad176"; ctx.stroke();
      const fy = name === "wiltFlower" ? 0 : -4;
      const fx = name === "wiltFlower" ? 4 : 0;
      const r = name === "sunflower" ? 7.5 : 5;
      for (let i = 0; i < 8; i++) {
        const ang = (i * Math.PI) / 4;
        ctx.beginPath(); ctx.arc(fx + Math.cos(ang) * (r * 0.65), fy + Math.sin(ang) * (r * 0.65), r * 0.36, 0, Math.PI * 2);
        fillStroke(ctx, name === "wiltFlower" ? "#cbd5e1" : "#ffc83d", 1);
      }
      ctx.beginPath(); ctx.arc(fx, fy, r * 0.52, 0, Math.PI * 2);
      fillStroke(ctx, "#7d4b2d", 1.2);
      if (name === "sunflower") {
        ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(fx - 1.4, fy - 0.8, 0.7, 0, Math.PI * 2); ctx.arc(fx + 1.4, fy - 0.8, 0.7, 0, Math.PI * 2); ctx.fill();
      }
      break;
    }
    case "duckBush": {
      ctx.beginPath(); ctx.ellipse(0, 2, 7.5, 5, 0, 0, Math.PI * 2);
      fillStroke(ctx, "#2ad176", 1.4);
      ctx.beginPath(); ctx.arc(-2.5, -3.5, 4.5, 0, Math.PI * 2);
      fillStroke(ctx, "#2ad176", 1.4);
      ctx.beginPath(); ctx.ellipse(-7, -3, 2, 1.2, 0, 0, Math.PI * 2);
      fillStroke(ctx, "#168a4b", 1.1);
      break;
    }
    case "carrot": {
      ctx.beginPath(); ctx.moveTo(-5.5, -5); ctx.lineTo(5.5, -5); ctx.lineTo(0, 10); ctx.closePath();
      fillStroke(ctx, "#ff7e29", 1.4);
      ctx.beginPath(); ctx.ellipse(-2.5, -7.5, 2.2, 3.8, -0.35, 0, Math.PI * 2);
      ctx.ellipse(2.5, -7.5, 2.2, 3.8, 0.35, 0, Math.PI * 2);
      fillStroke(ctx, "#2ad176", 1.2);
      break;
    }
    case "camera": {
      roundRectPath(ctx, -7.5, -5, 15, 10, 2.4);
      fillStroke(ctx, "#3d485c", 1.4);
      ctx.beginPath(); ctx.arc(0, 0, 3.6, 0, Math.PI * 2);
      fillStroke(ctx, "#26d9f2", 1.3);
      ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(-1.2, -1.2, 1.1, 0, Math.PI * 2); ctx.fill();
      roundRectPath(ctx, -4.5, -7, 4, 2.2, 0.8);
      fillStroke(ctx, "#99a9c2", 1.2);
      break;
    }
    case "polaroid": {
      roundRectPath(ctx, -5.5, -6.5, 11, 13, 1.4);
      fillStroke(ctx, "#ffffff", 1.3);
      roundRectPath(ctx, -4.2, -5.2, 8.4, 7.6, 0.8);
      ctx.fillStyle = "#52c8ff"; ctx.fill();
      ctx.fillStyle = "#ffc83d"; ctx.beginPath(); ctx.arc(1.5, -2.5, 1.5, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case "parcel":
    case "parcelStack": {
      const count = name === "parcelStack" ? 3 : 1;
      for (let i = 0; i < count; i++) {
        const yy = 3 - i * 6.5;
        const wob = name === "parcelStack" ? Math.sin(timeSec * 3.5 + i * 1.1) * (i * 0.9) : 0;
        roundRectPath(ctx, -6 + wob, yy - 3.5, 12, 6.8, 1.4);
        fillStroke(ctx, i % 2 ? "#e6b780" : "#dca364", 1.3);
        ctx.fillStyle = "#b87a42"; ctx.fillRect(-1.5 + wob, yy - 3.5, 3, 6.8);
      }
      break;
    }
    case "scanner": {
      roundRectPath(ctx, -4.5, -3.5, 8.5, 4.5, 1.4);
      fillStroke(ctx, "#3d485c", 1.3);
      roundRectPath(ctx, -3, 0.5, 3.2, 5.5, 1);
      fillStroke(ctx, "#526078", 1.3);
      ctx.fillStyle = "#f44353"; ctx.fillRect(3.2, -2.4, 1.6, 2.4);
      break;
    }
    case "horn": {
      ctx.beginPath(); ctx.moveTo(-6, 0); ctx.lineTo(5, -4.5); ctx.lineTo(5, 4.5); ctx.closePath();
      fillStroke(ctx, "#ffc83d", 1.4);
      ctx.beginPath(); ctx.arc(-6.5, 0, 2.4, 0, Math.PI * 2);
      fillStroke(ctx, "#f44353", 1.3);
      break;
    }
    case "staff": {
      ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(0, 12);
      ctx.lineWidth = 2.8; ctx.strokeStyle = INK; ctx.lineCap = "round"; ctx.stroke();
      ctx.lineWidth = 1.5; ctx.strokeStyle = "#8f5630"; ctx.stroke();
      drawStar(ctx, 0, -11, 5.2, 2.5, 4);
      fillStroke(ctx, "#38e8ff", 1.3);
      ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(-0.8, -11.8, 1.1, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case "orb": {
      const pulse = 1 + Math.sin(timeSec * 5) * 0.08;
      ctx.beginPath(); ctx.arc(0, 0, 6.8 * pulse, 0, Math.PI * 2);
      fillStroke(ctx, "#a862f7", 1.4);
      ctx.fillStyle = "rgba(174, 244, 255, 0.75)";
      ctx.beginPath(); ctx.arc(-2, -2, 2.4 * pulse, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case "frog": {
      ctx.beginPath(); ctx.ellipse(0, 1.5, 6.2, 4.6, 0, 0, Math.PI * 2);
      fillStroke(ctx, "#46d975", 1.4);
      ctx.beginPath(); ctx.arc(-3, -3.2, 2.2, 0, Math.PI * 2); ctx.arc(3, -3.2, 2.2, 0, Math.PI * 2);
      fillStroke(ctx, "#46d975", 1.3);
      ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(-3, -3.2, 1.3, 0, Math.PI * 2); ctx.arc(3, -3.2, 1.3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(-3, -3.2, 0.65, 0, Math.PI * 2); ctx.arc(3, -3.2, 0.65, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#ff9eb0"; ctx.beginPath(); ctx.arc(-3.8, 1.2, 1.1, 0, Math.PI * 2); ctx.arc(3.8, 1.2, 1.1, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case "broom": {
      ctx.beginPath(); ctx.moveTo(-14, 2); ctx.lineTo(14, -2);
      ctx.lineWidth = 3.2; ctx.strokeStyle = INK; ctx.lineCap = "round"; ctx.stroke();
      ctx.lineWidth = 1.6; ctx.strokeStyle = "#8f5630"; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-12, 2); ctx.lineTo(-20, -3.5); ctx.lineTo(-19, 6.5); ctx.closePath();
      fillStroke(ctx, "#e3b278", 1.4);
      break;
    }
    case "basketball":
    case "fireball": {
      ctx.beginPath(); ctx.arc(0, 0, 6.2, 0, Math.PI * 2);
      fillStroke(ctx, name === "fireball" ? "#ff7e29" : "#f57c29", 1.4);
      if (name === "fireball") {
        ctx.fillStyle = "#fff3a6"; ctx.beginPath(); ctx.arc(0, 0, 3.2, 0, Math.PI * 2); ctx.fill();
      } else {
        ctx.strokeStyle = INK; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(-6, 0); ctx.lineTo(6, 0); ctx.moveTo(0, -6); ctx.lineTo(0, 6); ctx.stroke();
      }
      break;
    }
    case "trophy": {
      ctx.beginPath(); ctx.moveTo(-6, -6); ctx.lineTo(6, -6); ctx.quadraticCurveTo(5.5, 2, 0, 3); ctx.quadraticCurveTo(-5.5, 2, -6, -6); ctx.closePath();
      fillStroke(ctx, "#ffc83d", 1.4);
      roundRectPath(ctx, -1.6, 2.5, 3.2, 3.8, 0.8); fillStroke(ctx, "#ffc83d", 1.2);
      roundRectPath(ctx, -4.5, 5.8, 9, 2.5, 1); fillStroke(ctx, "#b87a24", 1.3);
      break;
    }
    case "sunHalo": {
      for (let i = 0; i < 8; i++) {
        const ang = (i * Math.PI) / 4 + timeSec * 0.8;
        ctx.beginPath(); ctx.moveTo(Math.cos(ang) * 11, Math.sin(ang) * 11); ctx.lineTo(Math.cos(ang) * 15, Math.sin(ang) * 15);
        ctx.lineWidth = 2.2; ctx.strokeStyle = "#ffc83d"; ctx.lineCap = "round"; ctx.stroke();
      }
      ctx.beginPath(); ctx.arc(0, 0, 9.5, 0, Math.PI * 2);
      fillStroke(ctx, "#fff3a6", 1.4, "#ff9f1c");
      break;
    }
    case "paperPlane":
    case "jet": {
      ctx.beginPath(); ctx.moveTo(-8, 1); ctx.lineTo(9, -3); ctx.lineTo(-4, 5); ctx.lineTo(-3, 1.5); ctx.closePath();
      fillStroke(ctx, name === "jet" ? "#38b6ff" : "#ffffff", 1.3);
      break;
    }
    case "wrench": {
      roundRectPath(ctx, -1.8, -3, 3.6, 11, 1.2);
      fillStroke(ctx, "#99a9c2", 1.3);
      ctx.beginPath(); ctx.arc(0, -5, 4.4, 0.4, Math.PI * 2 - 0.4); ctx.lineTo(0, -5); ctx.closePath();
      fillStroke(ctx, "#cbd5e1", 1.3);
      break;
    }
    case "starBolt": {
      drawStar(ctx, 0, 0, 5.5, 2.8, 6);
      fillStroke(ctx, "#ffc83d", 1.3);
      ctx.beginPath(); ctx.arc(0, 0, 1.8, 0, Math.PI * 2); fillStroke(ctx, "#ffffff", 1);
      break;
    }
    case "gears": {
      for (const [gx, gy, dir, col] of [[-4.5, -2, 1, "#cbd5e1"], [4.5, 2.5, -1, "#ffc83d"]]) {
        ctx.save(); ctx.translate(gx, gy); ctx.rotate(timeSec * 2.4 * dir);
        drawStar(ctx, 0, 0, 5.2, 3.6, 6);
        fillStroke(ctx, col, 1.2);
        ctx.beginPath(); ctx.arc(0, 0, 1.6, 0, Math.PI * 2); fillStroke(ctx, "#526078", 1);
        ctx.restore();
      }
      break;
    }
    case "drill": {
      roundRectPath(ctx, -6, -4, 9.5, 5.5, 1.8); fillStroke(ctx, "#ffc83d", 1.4);
      roundRectPath(ctx, -4.5, 1, 3.5, 5, 1); fillStroke(ctx, "#526078", 1.3);
      ctx.beginPath(); ctx.moveTo(3.5, -2); ctx.lineTo(9.5, -1.2); ctx.lineTo(3.5, -0.4); ctx.closePath();
      fillStroke(ctx, "#cbd5e1", 1.2);
      break;
    }
    case "heartSculpt": {
      drawHeart(ctx, 0, 0, 6.2);
      fillStroke(ctx, "#ff6b9d", 1.4);
      break;
    }
    case "cake":
    case "cake3": {
      const tiers = name === "cake3" ? 3 : 1;
      for (let i = 0; i < tiers; i++) {
        const w = 13 - i * 3;
        const yy = 4 - i * 5;
        roundRectPath(ctx, -w / 2, yy - 3, w, 5.2, 1.4);
        fillStroke(ctx, "#fff7ed", 1.3);
        ctx.fillStyle = "#ff85b3"; ctx.fillRect(-w / 2 + 0.8, yy - 2.6, w - 1.6, 2);
      }
      ctx.beginPath(); ctx.arc(0, 4 - tiers * 5, 1.8, 0, Math.PI * 2);
      fillStroke(ctx, "#f44353", 1.1);
      break;
    }
    case "whisk": {
      roundRectPath(ctx, -1.4, 2, 2.8, 6.5, 1); fillStroke(ctx, "#e3b278", 1.2);
      ctx.beginPath(); ctx.ellipse(0, -3, 4.2, 5.2, 0, 0, Math.PI * 2);
      fillStroke(ctx, "rgba(255,255,255,0.45)", 1.3);
      ctx.beginPath(); ctx.ellipse(0, -3, 2, 5, 0, 0, Math.PI * 2); ctx.strokeStyle = INK; ctx.lineWidth = 1; ctx.stroke();
      break;
    }
    case "bread": {
      ctx.beginPath(); ctx.ellipse(0, 1, 7.5, 4.8, 0, 0, Math.PI * 2);
      fillStroke(ctx, "#e89e4c", 1.4);
      ctx.strokeStyle = "#fff3d6"; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(-3, -1); ctx.lineTo(-1, 1.5); ctx.moveTo(1, -1); ctx.lineTo(3, 1.5); ctx.stroke();
      break;
    }
    case "dough": {
      ctx.beginPath(); ctx.ellipse(0, 0, 9.5, 3.2, 0, 0, Math.PI * 2);
      fillStroke(ctx, "#fff3d6", 1.4);
      break;
    }
    case "sifter": {
      roundRectPath(ctx, -5, -4, 10, 7.5, 1.6);
      fillStroke(ctx, "#cbd5e1", 1.4);
      ctx.fillStyle = "#ffffff"; ctx.fillRect(-3.6, -2.8, 7.2, 2);
      break;
    }
    case "shuriken": {
      ctx.save(); ctx.rotate(timeSec * 8);
      drawStar(ctx, 0, 0, 6.5, 2.2, 4);
      fillStroke(ctx, "#cbd5e1", 1.3);
      ctx.beginPath(); ctx.arc(0, 0, 1.4, 0, Math.PI * 2); fillStroke(ctx, "#ffffff", 1);
      ctx.restore();
      break;
    }
    case "origamiHeart": {
      drawHeart(ctx, 0, 0, 5.8);
      fillStroke(ctx, "#ff7eb6", 1.3);
      ctx.strokeStyle = "rgba(255,255,255,0.65)"; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(0, -2); ctx.lineTo(0, 4.5); ctx.stroke();
      break;
    }
    case "teacup": {
      roundRectPath(ctx, -5, -3.5, 10, 7.5, 2.4);
      fillStroke(ctx, "#ffffff", 1.4);
      ctx.fillStyle = "#68d391"; ctx.beginPath(); ctx.ellipse(0, -2.5, 3.8, 1.2, 0, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case "smokePoof": {
      const s = 1 + Math.sin(timeSec * 4) * 0.06;
      ctx.save(); ctx.scale(s, s);
      ctx.beginPath();
      ctx.arc(-6, 1, 6, 0, Math.PI * 2); ctx.arc(6, 1, 6, 0, Math.PI * 2);
      ctx.arc(0, -4, 7.2, 0, Math.PI * 2); ctx.arc(0, 4, 6.5, 0, Math.PI * 2);
      fillStroke(ctx, "#f1f5f9", 1.5);
      ctx.restore();
      break;
    }
    case "log": {
      roundRectPath(ctx, -6, -7, 12, 16, 4);
      fillStroke(ctx, "#9c6236", 1.5);
      ctx.beginPath(); ctx.ellipse(0, -6.5, 5.5, 2.2, 0, 0, Math.PI * 2);
      fillStroke(ctx, "#e3b278", 1.2);
      // Cute sprout on top!
      ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(0, -11);
      ctx.strokeStyle = "#2ad176"; ctx.lineWidth = 1.6; ctx.stroke();
      ctx.beginPath(); ctx.ellipse(2.5, -11, 2.8, 1.5, -0.3, 0, Math.PI * 2); fillStroke(ctx, "#2ad176", 1.1);
      break;
    }
    case "sweetPotato": {
      ctx.beginPath(); ctx.ellipse(0, 0, 6.8, 4.2, -0.25, 0, Math.PI * 2);
      fillStroke(ctx, "#a8467a", 1.4);
      ctx.fillStyle = "#ffe066";
      ctx.beginPath(); ctx.ellipse(0, 0, 3.2, 2, -0.25, 0, Math.PI * 2); ctx.fill();
      break;
    }
    default: {
      // Fallback cute accent badge
      ctx.beginPath(); ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
      fillStroke(ctx, a, 1.3, d);
      break;
    }
  }
}

/**
 * Draw continuous 60fps analytical/seeded particle FX (ZERO jitter, ZERO discrete flicker!).
 */
export function drawChibiFx(ctx, fxName, intensity, ox, oy, timeSec, pal) {
  if (!fxName || intensity <= 0.02) return;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, intensity));
  ctx.translate(ox || 0, oy || 0);

  switch (fxName) {
    case "sparkles":
    case "stars": {
      const count = fxName === "stars" ? 6 : 7;
      const cols = ["#ffc83d", "#38e8ff", "#ff6eb4", "#fff3a6"];
      for (let i = 0; i < count; i++) {
        const phase = (timeSec * 0.75 + i * 0.37) % 1;
        const ang = i * 1.15 + timeSec * 0.4;
        const rad = 14 + (i % 3) * 5.5 + phase * 4;
        const px = 32 + Math.cos(ang) * rad;
        const py = 24 + Math.sin(ang) * (rad * 0.72) - phase * 6;
        const scale = Math.sin(phase * Math.PI) * (fxName === "stars" ? 3.8 : 3.2);
        if (scale <= 0.2) continue;
        drawStar(ctx, px, py, scale, scale * 0.42, 4);
        ctx.fillStyle = cols[i % cols.length];
        ctx.fill();
      }
      break;
    }
    case "hearts": {
      const cols = ["#ff5c93", "#ff85b3", "#ff9ec4"];
      for (let i = 0; i < 5; i++) {
        const p = (timeSec * 0.55 + i * 0.2) % 1;
        const px = 32 + (i - 2) * 8.5 + Math.sin(timeSec * 2.5 + i) * 3;
        const py = 30 - p * 24;
        const alpha = Math.sin(p * Math.PI);
        ctx.save();
        ctx.globalAlpha *= alpha;
        drawHeart(ctx, px, py, 2.6 + (i % 2) * 0.8);
        fillStroke(ctx, cols[i % cols.length], 0.9);
        ctx.restore();
      }
      break;
    }
    case "fire": {
      const cols = ["#ff4d36", "#ff8826", "#ffd93d"];
      for (let i = 0; i < 8; i++) {
        const p = (timeSec * 1.2 + i * 0.125) % 1;
        const px = 32 + Math.sin(i * 2.1 + timeSec * 4) * (5 * (1 - p * 0.5));
        const py = 39 - p * 18;
        const r = (3.8 - p * 2.6) * (0.85 + 0.15 * Math.sin(timeSec * 8 + i));
        ctx.save();
        ctx.globalAlpha *= (1 - p * 0.85);
        ctx.beginPath(); ctx.arc(px, py, Math.max(0.5, r), 0, Math.PI * 2);
        ctx.fillStyle = cols[Math.min(2, Math.floor(p * 3))];
        ctx.fill();
        ctx.restore();
      }
      break;
    }
    case "steam": {
      for (let i = 0; i < 4; i++) {
        const p = (timeSec * 0.45 + i * 0.25) % 1;
        const px = 32 + (i - 1.5) * 6 + Math.sin(timeSec * 2 + i * 1.7) * 3;
        const py = 32 - p * 22;
        ctx.save();
        ctx.globalAlpha *= Math.sin(p * Math.PI) * 0.72;
        ctx.beginPath(); ctx.arc(px, py, 2.2 + p * 2.6, 0, Math.PI * 2);
        ctx.fillStyle = "#ffffff"; ctx.fill();
        ctx.restore();
      }
      break;
    }
    case "bubbles": {
      for (let i = 0; i < 6; i++) {
        const p = (timeSec * 0.42 + i * 0.17) % 1;
        const px = 32 + (i - 2.5) * 7 + Math.sin(timeSec * 2.2 + i) * 3.5;
        const py = 36 - p * 30;
        const r = 2 + (i % 3) * 1.1;
        ctx.save();
        ctx.globalAlpha *= Math.sin(p * Math.PI);
        ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(174, 244, 255, 0.45)"; ctx.fill();
        ctx.lineWidth = 1; ctx.strokeStyle = "#38d9f5"; ctx.stroke();
        ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(px - r * 0.35, py - r * 0.35, r * 0.28, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
      break;
    }
    case "confetti": {
      const cols = ["#f44353", "#ffc83d", "#26d9f2", "#f557a8", "#2ad176", "#a862f7"];
      for (let i = 0; i < 10; i++) {
        const p = (timeSec * 0.38 + i * 0.1) % 1;
        const px = 8 + ((i * 19) % 48) + Math.sin(timeSec * 3 + i) * 4;
        const py = 4 + p * 44;
        ctx.save();
        ctx.globalAlpha *= Math.sin(p * Math.PI);
        ctx.translate(px, py);
        ctx.rotate(timeSec * 3.5 + i);
        ctx.fillStyle = cols[i % cols.length];
        ctx.fillRect(-2, -1.1, 4, 2.2);
        ctx.restore();
      }
      break;
    }
    case "snow":
    case "leaves":
    case "petals": {
      const col = fxName === "snow" ? "#ffffff" : fxName === "leaves" ? "#2ad176" : "#ff9ec4";
      for (let i = 0; i < 9; i++) {
        const p = (timeSec * 0.32 + i * 0.11) % 1;
        const px = 8 + ((i * 17) % 48) + Math.sin(timeSec * 2 + i) * 5;
        const py = 4 + p * 46;
        ctx.save();
        ctx.globalAlpha *= Math.sin(p * Math.PI);
        ctx.fillStyle = col;
        ctx.beginPath();
        if (fxName === "snow") ctx.arc(px, py, 1.7 + (i % 2) * 0.6, 0, Math.PI * 2);
        else ctx.ellipse(px, py, 2.4, 1.3, timeSec * 2 + i, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      break;
    }
    case "notes": {
      const cols = ["#f557a8", "#26d9f2", "#ffc83d", "#a862f7"];
      for (let i = 0; i < 4; i++) {
        const p = (timeSec * 0.48 + i * 0.25) % 1;
        const px = 14 + i * 12 + Math.sin(timeSec * 2.4 + i) * 3.5;
        const py = 32 - p * 24;
        ctx.save();
        ctx.globalAlpha *= Math.sin(p * Math.PI);
        ctx.fillStyle = cols[i % cols.length];
        ctx.strokeStyle = cols[i % cols.length];
        ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.ellipse(px, py, 2.1, 1.5, -0.3, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.moveTo(px + 1.8, py); ctx.lineTo(px + 1.8, py - 5.5); ctx.lineTo(px + 4.8, py - 4.5); ctx.stroke();
        ctx.restore();
      }
      break;
    }
    case "rainbow": {
      const cols = ["#ff5252", "#ff9e2c", "#ffd93d", "#46d975", "#38d9f5", "#a862f7"];
      for (let i = 0; i < cols.length; i++) {
        ctx.beginPath();
        ctx.arc(32, 34, 24 - i * 1.8, Math.PI * 1.12, Math.PI * 1.88);
        ctx.strokeStyle = cols[i];
        ctx.lineWidth = 1.9;
        ctx.lineCap = "round";
        ctx.stroke();
      }
      break;
    }
    case "halo": {
      const bob = Math.sin(timeSec * 3) * 1.2;
      ctx.beginPath(); ctx.ellipse(32, 6 + bob, 9.5, 2.6, 0, 0, Math.PI * 2);
      ctx.lineWidth = 3; ctx.strokeStyle = "#ffc83d"; ctx.stroke();
      ctx.lineWidth = 1.2; ctx.strokeStyle = "#fff9c4"; ctx.stroke();
      break;
    }
    case "lightbulb": {
      const pulse = 1 + Math.sin(timeSec * 6) * 0.06;
      ctx.save(); ctx.translate(32, 7); ctx.scale(pulse, pulse);
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        ctx.beginPath(); ctx.moveTo(Math.cos(a) * 6.2, Math.sin(a) * 6.2); ctx.lineTo(Math.cos(a) * 8.4, Math.sin(a) * 8.4);
        ctx.lineWidth = 1.4; ctx.strokeStyle = "#ffc83d"; ctx.lineCap = "round"; ctx.stroke();
      }
      ctx.beginPath(); ctx.arc(0, 0, 4.6, 0, Math.PI * 2);
      fillStroke(ctx, "#fff3a6", 1.3);
      roundRectPath(ctx, -2, 3.8, 4, 2.2, 0.8); fillStroke(ctx, "#8c9db5", 1.1);
      ctx.restore();
      break;
    }
    case "question":
    case "exclaim": {
      const bob = Math.sin(timeSec * 4) * 1.2;
      ctx.font = "900 11px system-ui, sans-serif";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      const sym = fxName === "question" ? "?" : "!";
      ctx.lineWidth = 2.8; ctx.strokeStyle = INK; ctx.strokeText(sym, 47, 11 + bob);
      ctx.fillStyle = "#ffc83d"; ctx.fillText(sym, 47, 11 + bob);
      break;
    }
    case "check": {
      ctx.beginPath(); ctx.moveTo(41, 13); ctx.lineTo(45, 17); ctx.lineTo(53, 8);
      ctx.lineWidth = 4.2; ctx.strokeStyle = INK; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.stroke();
      ctx.lineWidth = 2.4; ctx.strokeStyle = "#2ad176"; ctx.stroke();
      break;
    }
    case "zzz": {
      for (let i = 0; i < 3; i++) {
        const p = (timeSec * 0.45 + i * 0.33) % 1;
        ctx.save();
        ctx.globalAlpha *= Math.sin(p * Math.PI);
        ctx.font = `800 ${6 + i * 2}px system-ui, sans-serif`;
        ctx.fillStyle = "#38b6ff";
        ctx.fillText("Z", 44 + p * 8, 18 - p * 14);
        ctx.restore();
      }
      break;
    }
    case "ghost": {
      const bob = Math.sin(timeSec * 3) * 1.6;
      const gx = 46, gy = 12 + bob;
      ctx.beginPath(); ctx.arc(gx, gy, 5.2, Math.PI, 0);
      ctx.lineTo(gx + 5.2, gy + 5); ctx.lineTo(gx + 2.5, gy + 3.5); ctx.lineTo(gx, gy + 5.2);
      ctx.lineTo(gx - 2.5, gy + 3.5); ctx.lineTo(gx - 5.2, gy + 5); ctx.closePath();
      fillStroke(ctx, "rgba(255,255,255,0.92)", 1.2);
      ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(gx - 1.7, gy - 0.5, 0.85, 0, Math.PI * 2); ctx.arc(gx + 1.7, gy - 0.5, 0.85, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case "zap": {
      ctx.strokeStyle = "#ffc83d"; ctx.lineWidth = 1.8; ctx.lineJoin = "round";
      for (const sx of [-1, 1]) {
        const j = Math.sin(timeSec * 14 + sx) * 1.5;
        ctx.beginPath();
        ctx.moveTo(32 + sx * 13, 14 + j);
        ctx.lineTo(32 + sx * 18, 19);
        ctx.lineTo(32 + sx * 15, 22);
        ctx.lineTo(32 + sx * 21, 27 - j);
        ctx.stroke();
      }
      break;
    }
    case "radar":
    case "soundwave": {
      for (let i = 0; i < 3; i++) {
        const p = (timeSec * 0.9 + i * 0.33) % 1;
        ctx.save();
        ctx.globalAlpha *= (1 - p);
        ctx.beginPath();
        ctx.arc(44, 24, 4 + p * 14, -0.7, 0.7);
        ctx.strokeStyle = fxName === "radar" ? "#26d9f2" : "#ff6eb4";
        ctx.lineWidth = 1.8; ctx.lineCap = "round"; ctx.stroke();
        ctx.restore();
      }
      break;
    }
    case "laser": {
      ctx.beginPath(); ctx.moveTo(36, 36); ctx.lineTo(58, 36);
      ctx.strokeStyle = "rgba(244,67,83,0.45)"; ctx.lineWidth = 4; ctx.stroke();
      ctx.strokeStyle = "#ff4d5a"; ctx.lineWidth = 1.6; ctx.stroke();
      break;
    }
    case "glint": {
      const sweep = Math.sin(timeSec * 3.5) * 8;
      ctx.save(); ctx.translate(32 + sweep, 22);
      drawStar(ctx, 0, 0, 8, 1.8, 4);
      ctx.fillStyle = "#ffffff"; ctx.fill();
      ctx.restore();
      break;
    }
    case "aura": {
      const pulse = 1 + Math.sin(timeSec * 4) * 0.05;
      ctx.beginPath(); ctx.arc(32, 34, 23 * pulse, 0, Math.PI * 2);
      ctx.strokeStyle = pal?.A || "#ffc83d";
      ctx.lineWidth = 2.2;
      ctx.setLineDash([4, 4]);
      ctx.lineDashOffset = -timeSec * 14;
      ctx.stroke();
      ctx.setLineDash([]);
      break;
    }
    case "smoke":
    case "foam": {
      for (let i = 0; i < 6; i++) {
        const p = (timeSec * 0.6 + i * 0.16) % 1;
        const px = 32 + Math.cos(i * 1.4) * (6 + p * 14);
        const py = 36 - p * 14 + Math.sin(i * 2) * 4;
        ctx.save();
        ctx.globalAlpha *= Math.sin(p * Math.PI) * 0.85;
        ctx.beginPath(); ctx.arc(px, py, 3.2 + p * 3.2, 0, Math.PI * 2);
        ctx.fillStyle = fxName === "foam" ? "#ffffff" : "#e2e8f0"; ctx.fill();
        ctx.restore();
      }
      break;
    }
    case "musicbars": {
      const cols = ["#ff5c93", "#ffc83d", "#26d9f2", "#a862f7"];
      for (let i = 0; i < 4; i++) {
        const h = 4 + Math.abs(Math.sin(timeSec * 5 + i * 1.2)) * 9;
        ctx.fillStyle = cols[i];
        roundRectPath(ctx, 8 + i * 4.5, 18 - h, 3, h, 1); ctx.fill();
        roundRectPath(ctx, 44 + i * 3.5, 18 - h * 0.85, 2.6, h * 0.85, 1); ctx.fill();
      }
      break;
    }
    case "code": {
      const syms = ["</>", "{}", "OK", "++"];
      ctx.font = "800 6px monospace"; ctx.textAlign = "center";
      for (let i = 0; i < 4; i++) {
        const p = (timeSec * 0.5 + i * 0.25) % 1;
        ctx.save(); ctx.globalAlpha *= Math.sin(p * Math.PI);
        ctx.fillStyle = i % 2 ? "#2ad176" : "#38d9f5";
        ctx.fillText(syms[i], 14 + i * 12, 26 - p * 18);
        ctx.restore();
      }
      break;
    }
    case "sweat": {
      const p = (timeSec * 0.9) % 1;
      ctx.save(); ctx.globalAlpha *= Math.sin(p * Math.PI);
      const x = 46, y = 14 + p * 7;
      ctx.beginPath(); ctx.moveTo(x, y - 3); ctx.quadraticCurveTo(x + 2.5, y + 1, x, y + 2.5); ctx.quadraticCurveTo(x - 2.5, y + 1, x, y - 3); ctx.closePath();
      fillStroke(ctx, "#38d9f5", 1);
      ctx.restore();
      break;
    }
    default:
      break;
  }

  ctx.restore();
}
