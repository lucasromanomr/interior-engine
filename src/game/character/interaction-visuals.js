import * as T from 'three';
import { MODULOS, criarModulo as createModule } from '../../assets/catalog.js';
import { getObjectRole } from './interaction-rules.js';

const lambertMaterial = (c, x = {}) => new T.MeshLambertMaterial({ color: c, ...x }),
  unlitMaterial = (c, x = {}) => new T.MeshBasicMaterial({ color: c, ...x });
const addBox = (g, w, h, d, x, y, z, m) => {
  const o = new T.Mesh(new T.BoxGeometry(w, h, d), m);
  o.position.set(x, y, z);
  g.add(o);
  return o;
};
const addSphere = (g, r, x, y, z, m) => {
  const o = new T.Mesh(new T.SphereGeometry(r, 10, 8), m);
  o.position.set(x, y, z);
  g.add(o);
  return o;
};
// Position each particle at its normalized age, from 0 to 1.
function particles(g, n, r, m, lifetime, animateParticle) {
  const l = Array.from({ length: n }, (_, i) => {
    const o = addSphere(g, r, 0, 0, 0, m);
    o.userData = { f: i / n, s: Math.random(), q: Math.random() };
    return o;
  });
  return (t) => {
    for (const o of l) {
      const u = (t / lifetime + o.userData.f) % 1;
      animateParticle(o, u, o.userData);
    }
  };
}
const steam = (g, x, y, z, a = 0.5) =>
  particles(
    g,
    7,
    0.045,
    lambertMaterial('#ffffff', { transparent: true, opacity: 0.38, depthWrite: false }),
    2.2,
    (o, u, d) => {
      o.position.set(x + Math.sin(u * 7 + d.s * 6) * 0.05, y + u * a, z + (d.q - 0.5) * 0.1);
      o.scale.setScalar(0.4 + Math.sin(u * Math.PI) * 1.2);
    },
  );
const waterStream = (g, x, y0, z, y1, n = 12) =>
  particles(g, n, 0.012, unlitMaterial('#a5e2f5'), 0.45, (o, u, d) => {
    o.position.set(x + (d.s - 0.5) * 0.03, y0 + (y1 - y0) * u, z + (d.q - 0.5) * 0.03);
    o.scale.set(1, 2.6, 1);
  });
const flame = (g, x, y, z, r = 0.1, a = 0.3) => {
  const ps = [
    ['#ff7a1c', 1],
    ['#ffc640', 0.6],
  ].map(([c, k]) =>
    particles(g, 7, r * 0.42 * k, unlitMaterial(c), 0.7, (o, u, d) => {
      o.position.set(
        x + (d.s - 0.5) * r * 1.6 * (1 - u * 0.6),
        y + u * a * k,
        z + (d.q - 0.5) * r * (1 - u * 0.5),
      );
      o.scale.setScalar(Math.max(0.05, 1.3 * (1 - u)));
    }),
  );
  return (t) => ps.forEach((p) => p(t));
};
const floatingNotes = (g, y) => {
  const palette = ['#ffc94d', '#8deff0', '#ff8fb0'],
    l = Array.from({ length: 5 }, (_, i) => {
      const n = new T.Group(),
        m = unlitMaterial(palette[i % 3]);
      addSphere(n, 0.035, 0, 0, 0, m).scale.set(1.2, 0.9, 0.6);
      addBox(n, 0.012, 0.15, 0.012, 0.035, 0.075, 0, m);
      addBox(n, 0.05, 0.03, 0.012, 0.055, 0.14, 0, m);
      g.add(n);
      return n;
    });
  return (t) =>
    l.forEach((n, i) => {
      const u = (t / 2.6 + i / 5) % 1;
      n.position.set(Math.sin(u * 6 + i * 2) * 0.22 + (i - 2) * 0.07, y + u * 0.8, 0.1);
      n.scale.setScalar(Math.sin(u * Math.PI) * 1.15 + 0.01);
    });
};

// Use the dominant furniture color so the animated door matches the model.
const furnitureColors = new Map();
export function getFurnitureColor(o) {
  const k = o.modulo + JSON.stringify(o.materiais || {});
  if (furnitureColors.has(k)) return furnitureColors.get(k);
  const g = createModule({ ...o, id: 'x' }),
    por = new Map();
  let r = '#b98f66';
  g.traverse((m) => {
    if (!m.isMesh || m.material.transparent) return;
    m.geometry.computeBoundingBox();
    const s = m.geometry.boundingBox.getSize(new T.Vector3()).multiply(m.scale),
      a = s.x * s.y;
    por.set(m.material, (por.get(m.material) || 0) + a);
  });
  const m = [...por].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (m) {
    r = '#' + m.color.getHexString();
    const im = m.map?.image;
    if (im)
      try {
        const c = document.createElement('canvas');
        c.width = c.height = 1;
        const q = c.getContext('2d');
        q.drawImage(im, 0, 0, 1, 1);
        const d = q.getImageData(0, 0, 1, 1).data;
        r =
          '#' +
          new T.Color(d[0] / 255, d[1] / 255, d[2] / 255)
            .convertSRGBToLinear()
            .multiply(m.color)
            .getHexString();
      } catch {}
  }
  furnitureColors.set(k, r);
  return r;
}
// Draw a cabinet interior and animate one or two hinged door panels.
function animateCabinet(
  g,
  { L, H, P, o },
  {
    y0 = 0.06,
    y1 = 0.97,
    doorCount = L > 0.75 ? 2 : 1,
    interiorColor = '#3a302a',
    glowColor = null,
    itemColors = [],
    clothingColors,
  } = {},
) {
  const z = P / 2 + 0.006,
    a = H * y0,
    h = H * (y1 - y0),
    w = L * 0.94,
    cor = lambertMaterial(getFurnitureColor(o), { side: T.DoubleSide });
  addBox(
    g,
    w,
    h,
    0.006,
    0,
    a + h / 2,
    z,
    glowColor ? unlitMaterial(glowColor) : lambertMaterial(interiorColor),
  );
  const n = Math.max(1, Math.round(h / 0.36)),
    pr = lambertMaterial(glowColor ? '#c7dbe0' : '#75614f');
  if (clothingColors) {
    addBox(g, w, 0.02, 0.03, 0, a + h * 0.9, z + 0.02, lambertMaterial('#c9ccd0'));
    const m = Math.floor(w / 0.085);
    for (let i = 0; i < m; i++) {
      const c = h * (0.42 + ((i * 7) % 5) * 0.055);
      addBox(
        g,
        0.06,
        c,
        0.035,
        -w / 2 + 0.06 + i * 0.085,
        a + h * 0.88 - c / 2,
        z + 0.02,
        lambertMaterial(clothingColors[i % clothingColors.length]),
      );
    }
  } else for (let i = 0; i <= n; i++) addBox(g, w, 0.015, 0.03, 0, a + (h * i) / n, z + 0.015, pr);
  itemColors.length &&
    !clothingColors &&
    Array.from({ length: n }).forEach((_, i) => {
      for (let j = 0; j < Math.floor(w / 0.13); j++) {
        const e = 0.07 + ((i * 3 + j * 5) % 4) * 0.022;
        if ((i + j * 2) % 5)
          addBox(
            g,
            0.07,
            Math.min(e, (h / n) * 0.75),
            0.035,
            -w / 2 + 0.09 + j * 0.13,
            a + (h * i) / n + Math.min(e, (h / n) * 0.75) / 2 + 0.01,
            z + 0.022,
            lambertMaterial(itemColors[(i * 2 + j) % itemColors.length]),
          );
      }
    });
  const hinges = Array.from({ length: doorCount }, (_, i) => {
    const s = i ? 1 : -1,
      p = new T.Group();
    p.position.set((s * w) / 2, a, z + 0.02);
    addBox(p, w / doorCount - 0.01, h, 0.025, (-s * w) / doorCount / 2, h / 2, 0, cor);
    addBox(
      p,
      0.015,
      Math.min(0.2, h * 0.4),
      0.03,
      -s * (w / doorCount - 0.05),
      h * 0.55,
      0.02,
      lambertMaterial('#d9d9d6'),
    );
    g.add(p);
    return [p, s];
  });
  let u = 0;
  return (t, dt) => {
    u = Math.min(1, u + dt * 2.6);
    const e = 1 - (1 - u) ** 3;
    for (const [p, s] of hinges) p.rotation.y = s * e * 1.85;
  };
}
const CHANNEL_COLORS = [
  ['#274690', '#e8c547', '#c84630'],
  ['#1b7f5c', '#f2efe6', '#e07a5f'],
  ['#5b2a86', '#f49d6e', '#56cbf9'],
  ['#0b132b', '#6fffe9', '#ff5d8f'],
];
// Each effect receives the object, group, and dimensions in meters. The result can provide an update, cleanup, or light.
export const INTERACTION_EFFECTS = {
  luz: ({ g, L, H, o }) => {
    const ceilingMounted = MODULOS[o.modulo].apoio === 'teto',
      y = ceilingMounted ? H * 0.15 : H * 0.82;
    const m = new T.MeshBasicMaterial({
      color: '#ffd88a',
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      blending: T.AdditiveBlending,
    });
    for (const r of [0.16, 0.3, 0.46]) addSphere(g, r, 0, y, 0, m);
    return { luz: [0, y + 0.1, 0.15, '#ffcf8a', 1] };
  },
  tv: ({ g, L, H, P, o }) => {
    const p = o.modulo === 'televisao-parede',
      w = L * 0.97,
      h = p ? H * 0.95 : H * 0.86,
      y = p ? H * 0.5 : H * 0.54,
      z = p ? 0.026 : 0.028,
      c = document.createElement('canvas');
    c.width = 96;
    c.height = 54;
    const x = c.getContext('2d'),
      tx = new T.CanvasTexture(c);
    tx.colorSpace = T.SRGBColorSpace;
    const m = new T.Mesh(new T.PlaneGeometry(w, h), unlitMaterial('#ffffff', { map: tx }));
    m.position.set(0, y, z);
    g.add(m);
    let u = -1;
    return {
      luz: [0, y, 0.5, '#9fc4ff', 0.5],
      passo: (t) => {
        const q = Math.floor(t * 9);
        if (q === u) return;
        u = q;
        const cs = CHANNEL_COLORS[Math.floor(t / 4) % CHANNEL_COLORS.length];
        x.fillStyle = cs[0];
        x.fillRect(0, 0, 96, 54);
        x.fillStyle = cs[1];
        const a = ((t * 26) % 120) - 12;
        x.beginPath();
        x.arc(a, 27 + Math.sin(t * 3) * 9, 9, 0, 7);
        x.fill();
        x.fillStyle = cs[2];
        for (let i = 0; i < 5; i++)
          x.fillRect(i * 20 + 3, 54 - 6 - Math.abs(Math.sin(t * 2 + i)) * 16, 13, 30);
        x.fillStyle = 'rgba(255,255,255,.85)';
        x.fillRect(4, 4, 18, 5);
        tx.needsUpdate = true;
      },
    };
  },
  pc: ({ g, L, H, o }) => {
    const note = o.modulo === 'notebook',
      m = new T.Group();
    m.position.set(note ? 0 : -0.08, note ? 0.125 : 0.29, note ? -0.1 : -0.088);
    if (note) m.rotation.x = -0.18;
    g.add(m);
    const w = note ? 0.3 : 0.57,
      h = note ? 0.18 : 0.32;
    addBox(m, w, h, 0.004, 0, 0, 0, unlitMaterial('#f2f6f8'));
    addBox(m, w, h * 0.12, 0.006, 0, h * 0.44, 0.001, unlitMaterial('#2b5c6a'));
    const b = Array.from({ length: 6 }, (_, i) => {
      const q = addBox(
        m,
        w * 0.8,
        h * 0.055,
        0.006,
        0,
        h * (0.28 - i * 0.12),
        0.001,
        unlitMaterial(['#6a7f8a', '#d49f3a', '#6a7f8a', '#4f8a6b', '#6a7f8a', '#b9443d'][i]),
      );
      return q;
    });
    return {
      luz: [0, H * 0.6, 0.35, '#bfe0ff', 0.35],
      passo: (t) =>
        b.forEach((q, i) => {
          const k =
            Math.max(0.02, Math.min(1, ((t * 0.7) % 7) - i)) * (0.55 + ((i * 37) % 40) / 100);
          q.scale.x = k;
          q.position.x = -w * 0.4 * (1 - k);
        }),
    };
  },
  geladeira: (a) => {
    const p = animateCabinet(a.g, a, {
      y0: 0.04,
      y1: 0.98,
      glowColor: '#eaf7fb',
      itemColors: ['#e8533f', '#f2b53a', '#5da75b', '#f4f1e8', '#7a4fa0', '#3f8fc0'],
    });
    return { passo: p, luz: [0, a.H * 0.6, a.P / 2 + 0.4, '#dff4ff', 0.5] };
  },
  roupa: (a) =>
    /arara|chapeleira|cabideiro/.test(getObjectRole(a.o))
      ? {}
      : {
          passo: animateCabinet(a.g, a, {
            y0: 0.05,
            clothingColors: [
              '#e8b23c',
              '#4f8a6b',
              '#b9443d',
              '#f1eee6',
              '#2f9fb0',
              '#9fb4dc',
              '#7c3440',
            ],
          }),
        },
  abre: (a) => {
    const isTall = a.H > 1.3;
    return {
      passo: animateCabinet(a.g, a, {
        y0: isTall ? 0.04 : 0.1,
        y1: isTall ? 0.97 : 0.86,
        itemColors: ['#d9cfbd', '#c0694a', '#2b5c6a', '#d49f3a', '#e6e0d3', '#7d9576'],
      }),
    };
  },
  cozinha: (a) => {
    const { g, L, H, P } = a,
      isTall = H > 1.4,
      y = isTall ? H * 0.4 : Math.min(H, 0.95),
      z = isTall ? P / 2 + 0.1 : 0.02;
    if (isTall) {
      addBox(g, L * 0.86, 0.3, 0.01, 0, y, P / 2 + 0.012, unlitMaterial('#ff9b3d'));
      return {
        luz: [0, y, P / 2 + 0.4, '#ff9b3d', 0.6],
        passo: steam(g, 0, y + 0.2, P / 2 + 0.1, 0.6),
      };
    }
    const pa = lambertMaterial('#3b4147'),
      q = new T.Mesh(new T.CylinderGeometry(0.14, 0.115, 0.07, 24, 1), pa);
    q.position.set(-0.14, y + 0.06, z + 0.08);
    g.add(q);
    addBox(g, 0.025, 0.02, 0.2, -0.14, y + 0.08, z + 0.3, pa);
    const c = new T.Mesh(
      new T.CylinderGeometry(0.125, 0.125, 0.01, 20),
      lambertMaterial('#e2832f'),
    );
    c.position.set(-0.14, y + 0.097, z + 0.08);
    g.add(c);
    const f = particles(g, 12, 0.014, unlitMaterial('#5fa8ff'), 0.3, (o, u, d) => {
        const w = d.f * 6.28;
        o.position.set(
          -0.14 + Math.cos(w) * 0.1,
          y + 0.01 + u * 0.02,
          z + 0.08 + Math.sin(w) * 0.1,
        );
      }),
      v = steam(g, -0.14, y + 0.12, z + 0.08, 0.6);
    return {
      luz: [0, y + 0.3, 0.3, '#ffb066', 0.35],
      passo: (t) => {
        f(t);
        v(t);
      },
    };
  },
  fogo: ({ g, H, P }) => {
    const f = flame(g, 0, 0.14, P * 0.18, 0.24, 0.42);
    return { luz: [0, 0.5, P / 2 + 0.5, '#ff9440', 1.1], passo: f };
  },
  pia: ({ g, H, L, P, o }) => {
    const y = Math.min(H, 0.96),
      x = o.modulo === 'balcao-pia' ? -L / 2 + 0.38 : 0;
    return { passo: waterStream(g, x, y + 0.17, 0.02, y - 0.04) };
  },
  banho: ({ g, H }) => {
    const f = particles(g, 46, 0.011, unlitMaterial('#b9e8f7'), 0.5, (o, u, d) => {
        o.position.set((d.s - 0.5) * 0.34 - 0.1, H * 0.94 * (1 - u), (d.q - 0.5) * 0.34);
        o.scale.set(1, 3.2, 1);
      }),
      v = steam(g, 0, 0.9, 0.1, 1);
    return {
      passo: (t) => {
        f(t);
        v(t);
      },
    };
  },
  banheira: ({ g, L, P }) => {
    const m = lambertMaterial('#ffffff');
    for (let i = 0; i < 26; i++)
      addSphere(
        g,
        0.045 + ((i * 7) % 5) * 0.012,
        (((i * 37) % 100) / 100 - 0.5) * L * 0.68,
        0.49,
        (((i * 61) % 100) / 100 - 0.5) * P * 0.55,
        m,
      );
    return { passo: steam(g, 0, 0.55, 0, 0.7) };
  },
  lavadora: ({ g, L, H, P }) => {
    const d = new T.Group();
    d.position.set(0, H * 0.46, P / 2 + 0.03);
    const f = new T.Mesh(
      new T.CircleGeometry(Math.min(L, H) * 0.27, 28),
      lambertMaterial('#6fb6cf'),
    );
    d.add(f);
    ['#e8b23c', '#b9443d', '#f4f1e8', '#4f8a6b'].forEach((c, i) => {
      const b = addSphere(
        d,
        0.07,
        Math.cos(i * 1.57) * 0.08,
        Math.sin(i * 1.57) * 0.08,
        0.005,
        lambertMaterial(c),
      );
      b.scale.z = 0.3;
    });
    g.add(d);
    const led = addSphere(g, 0.014, L * 0.32, H * 0.92, P / 2 + 0.01, unlitMaterial('#66ff9e'));
    return {
      passo: (t) => {
        d.rotation.z = Math.sin(t * 0.6) * 9;
        led.visible = t % 1 < 0.6;
      },
    };
  },
  disco: ({ g, H }) => {
    const n = floatingNotes(g, H + 0.1);
    return { passo: n };
  },
  vento: ({ g, H, P, o }) => {
    const ceilingMounted = MODULOS[o.modulo].apoio === 'teto',
      l = [0, 1, 2].map((i) =>
        addBox(
          g,
          0.012,
          0.012,
          0.34,
          (i - 1) * 0.13,
          H * 0.6,
          P / 2,
          unlitMaterial('#dff4fa', { transparent: true, opacity: 0.7 }),
        ),
      );
    return {
      passo: (t) =>
        l.forEach((q, i) => {
          const u = (t * 0.9 + i * 0.33) % 1;
          q.position.z = P / 2 + u * 0.9;
          q.position.y = H * (ceilingMounted ? 0.2 : 0.6) - u * 0.2;
          q.scale.z = Math.sin(u * Math.PI) + 0.02;
        }),
    };
  },
  cafe: ({ g, H }) => ({ passo: steam(g, 0, H * 0.3, 0.08, 0.45) }),
  eletro: ({ g, L, H, P }) => {
    const l = addBox(
      g,
      L * 0.5,
      H * 0.5,
      0.006,
      -L * 0.1,
      H * 0.5,
      P / 2 + 0.004,
      unlitMaterial('#ffcf70', { transparent: true, opacity: 0.8 }),
    );
    const v = steam(g, 0, H, 0, 0.35);
    return {
      passo: (t) => {
        v(t);
        l.material.opacity = 0.6 + Math.sin(t * 9) * 0.2;
      },
    };
  },
  peixe: ({ g, H }) => ({
    luz: [0, H * 0.7, 0.2, '#8fe0ff', 0.5],
    passo: particles(g, 9, 0.008, lambertMaterial('#e8b070'), 1.6, (o, u, d) =>
      o.position.set((d.s - 0.5) * 0.3, H * (0.85 - u * 0.6), (d.q - 0.5) * 0.12),
    ),
  }),
  agua: ({ g, H, P }) => ({ passo: waterStream(g, 0, H * 0.45, P / 2, H * 0.25, 8) }),
  regar: ({ g, H }) => ({
    passo: particles(g, 14, 0.012, unlitMaterial('#8fd6f2'), 0.6, (o, u, d) =>
      o.position.set((d.s - 0.5) * 0.24, H + 0.35 - u * 0.4, (d.q - 0.5) * 0.24 + 0.08),
    ),
  }),
  estrelas: ({ g, H }) => ({
    passo: particles(g, 12, 0.022, unlitMaterial('#ffe08a'), 1.1, (o, u, d) => {
      const a = d.f * 6.28 + u * 2;
      o.position.set(Math.cos(a) * 0.45, 0.3 + u * 1.5, Math.sin(a) * 0.45);
      o.scale.setScalar(Math.sin(u * Math.PI) + 0.01);
    }),
  }),
  musica: ({ g, H }) => ({ passo: floatingNotes(g, H + 0.05) }),
};
// Props attached to the character’s hand.
export const HELD_PROPS = {
  livro: () => {
    const g = new T.Group();
    for (const s of [-1, 1]) {
      const p = addBox(g, 0.13, 0.012, 0.19, s * 0.062, 0, 0, lambertMaterial('#fbf7ec'));
      p.rotation.z = s * 0.22;
      const c = addBox(g, 0.135, 0.008, 0.2, s * 0.063, -0.012, 0, lambertMaterial('#b9443d'));
      c.rotation.z = s * 0.22;
    }
    g.position.set(-0.19, 0.02, 0.1);
    g.rotation.set(1.9, 0, 0);
    return g;
  },
  caneca: () => {
    const g = new T.Group(),
      o = new T.Mesh(new T.CylinderGeometry(0.036, 0.03, 0.085, 16), lambertMaterial('#f7f4ee'));
    g.add(o);
    const a = new T.Mesh(new T.TorusGeometry(0.024, 0.007, 6, 14), lambertMaterial('#f7f4ee'));
    a.position.x = 0.042;
    g.add(a);
    g.position.set(0, -0.01, 0.05);
    g.rotation.x = 1.5;
    return g;
  },
  maca: () => {
    const g = new T.Group();
    addSphere(g, 0.04, 0, 0, 0, lambertMaterial('#d8402f'));
    addBox(g, 0.008, 0.03, 0.008, 0, 0.045, 0, lambertMaterial('#5b3a22'));
    g.position.set(0, -0.03, 0.05);
    return g;
  },
  regador: () => {
    const g = new T.Group(),
      m = lambertMaterial('#3f9fb5'),
      o = new T.Mesh(new T.CylinderGeometry(0.07, 0.08, 0.13, 18), m);
    g.add(o);
    const b = addBox(g, 0.02, 0.02, 0.2, 0, 0.02, 0.14, m);
    b.rotation.x = -0.6;
    g.position.set(0, -0.1, 0.06);
    g.rotation.x = 1.3;
    return g;
  },
  colher: () => {
    const g = new T.Group();
    addBox(g, 0.014, 0.26, 0.014, 0, -0.1, 0.02, lambertMaterial('#a5713f'));
    return g;
  },
  halter: () => {
    const g = new T.Group(),
      m = lambertMaterial('#2b5c6a');
    addBox(g, 0.16, 0.025, 0.025, 0, 0, 0, lambertMaterial('#c3c8ca'));
    for (const s of [-1, 1]) addBox(g, 0.045, 0.1, 0.1, s * 0.09, 0, 0, m);
    g.position.y = -0.03;
    return g;
  },
  taco: () => {
    const g = new T.Group();
    addBox(g, 0.018, 0.018, 1.3, 0, 0, 0.3, lambertMaterial('#d8b077'));
    return g;
  },
  urso: () => {
    const g = new T.Group(),
      m = lambertMaterial('#b07a45');
    addSphere(g, 0.1, 0, 0, 0, m).scale.y = 1.2;
    addSphere(g, 0.08, 0, 0.16, 0.02, m);
    for (const s of [-1, 1]) {
      addSphere(g, 0.03, s * 0.06, 0.23, 0.01, m);
      addSphere(g, 0.035, s * 0.1, 0.03, 0.03, m);
    }
    g.position.set(-0.2, 0, 0.1);
    g.rotation.x = 1.7;
    return g;
  },
  violao: () => {
    const g = new T.Group(),
      m = lambertMaterial('#b07a45');
    for (const [r, y] of [
      [0.16, 0],
      [0.12, 0.19],
    ]) {
      const o = new T.Mesh(new T.CylinderGeometry(r, r, 0.08, 24), m);
      o.rotation.x = Math.PI / 2;
      o.position.y = y;
      g.add(o);
    }
    const f = new T.Mesh(new T.CircleGeometry(0.045, 18), lambertMaterial('#24272b'));
    f.position.set(0, 0.1, 0.042);
    g.add(f);
    addBox(g, 0.05, 0.5, 0.03, 0, 0.5, 0.02, lambertMaterial('#6d432b'));
    addBox(g, 0.07, 0.12, 0.025, 0, 0.8, 0.02, lambertMaterial('#6d432b'));
    return g;
  },
};
