import * as THREE from 'three';
import { handheld } from './handheld.js';
import { shares } from './twoeyes.js';

// Зрение стрелка.
//
// Резкость: глаз видит чётко только то, на чём сфокусирован. Кружок размытия — диаметр
// зрачка, умноженный на разницу расстояний в диоптриях.
//
// Два глаза: оба сведены на точку, куда смотрит стрелок. Она видна одинаково, а всё, что
// ближе или дальше, у второго глаза сдвинуто — поэтому двоится. Смотришь на мушку —
// двоится мишень; смотришь на мишень — двоится пистолет. Образ неведущего глаза мозг
// приглушает, но не убирает совсем, у кого насколько. Каким бы сильным он ни был, свой пистолет от него
// не бледнеет: там, где один глаз видит руки, а другой даль, берут верх руки. Поэтому вместе с картинкой
// размывается и отметка, где пистолет и руки.
//
// Заклеенный коллиматор: ведущий глаз видит в окне только ровную ленту и точку на ней. Где одному глазу
// показывать нечего, мозг берёт картинку другого, и точка ложится на мишень. Стоит свести глаза на самом
// прицеле, и второй глаз тоже видит ленту: мишень пропадает.
//
// Полное размытие дорогое, поэтому сначала считается черновик в половинном размере. Он же
// отмечает, где рядом есть резкое. Там размытие считается заново в полном размере,
// в остальных местах разницы не видно и берётся черновик.
const HALF_IS_ENOUGH = 2.5; // точек экрана: при таком размытии половинного размера хватает

const fragment = /* glsl */ `
  uniform sampler2D tColor;
  uniform sampler2D tDepth;
  uniform sampler2D tDraft;
  uniform sampler2D tHand;
  uniform sampler2D tSecond;
  uniform sampler2D tSecondHand;
  uniform vec2 pixel;
  uniform float near, far, focus, blur, maxRadius;
  uniform vec3 second; // доля второго глаза: поверх своего пистолета, где оба видят одно и то же, на месте второго пистолета
  // Заклеенное окно: cover — насколько прямо в него смотрят, place — где оно на экране, toWindow — из
  // экрана в метры окна; dotAt — где точка, dotSize — её радиус и размытие, точек экрана.
  uniform sampler2D tCrisp;
  uniform float cover, behindCover, crisp, corner, edge, dotLight;
  uniform mat2 toWindow;
  uniform vec2 place, halfWindow, dotAt, dotSize;
  varying vec2 vUv;
  #ifdef DRAFT
    layout(location = 0) out vec4 picture;
    layout(location = 1) out vec4 hand;
  #endif

  // Блик от вспышки бывает ярче, чем вмещает снимок: ограничиваем, иначе он испортит соседей.
  // Размер копии задаём сами: внутри ветвлений видеокарта выбирает его наугад и рисует пунктир.
  float diopters(vec2 uv) {
    float d = texture2D(tDepth, uv).r;
    return (far - d * (far - near)) / (near * far);
  }
  // Цвет точки и отметка, пистолет ли это с руками: всё, что ближе полутора метров, — да, дальше трёх — нет.
  vec4 light(vec2 uv, float copy, float dpt) {
    return vec4(min(textureLod(tColor, uv, copy).rgb, vec3(30.0)), smoothstep(0.33, 0.67, dpt));
  }
  float radius(float dpt) { return min(abs(focus - dpt) * blur, maxRadius); }
  float share(float r) { return 1.0 / max(r * r, 0.5); }

  // Цвет и отметка после размытия; в nearest и widest — наименьший и наибольший кружок поблизости.
  // start = TAPS — только плотный набор: рядом нет ничего сильно размытого.
  vec4 gather(int start, out float nearest, out float widest) {
    float here = diopters(vUv);
    float hereRadius = radius(here);
    nearest = widest = hereRadius;
    float w = share(hereRadius);
    vec4 sum = light(vUv, 0.0, here) * w;
    float total = w;
    vec4 closeSum = vec4(0.0); // то, что ближе этой точки и размыто поверх неё
    float close = 0.0;
    vec4 openSum = vec4(0.0); // то, что дальше и просвечивает сквозь размытый край
    float open = 0.0, openTotal = 0.0;
    // Широкий набор точек ловит большие кружки, плотный — маленькие: иначе у почти резких
    // краёв в кружок попадает то одна точка, то ни одной, и край рябит.
    // Набор чуть шире самого большого кружка, иначе у размытого края виден обрез.
    float reach = maxRadius * 1.12;
    float cell = reach * reach / float(TAPS), fineCell = FINE * FINE / float(FINE_TAPS);
    float copy = max(0.0, 0.5 * log2(cell) + 0.5); // уменьшенная копия по шагу между точками
    float wideSoft = max(0.8, 0.7 * sqrt(cell)); // край кружка не резче, чем шаг между точками
    for (int i = start; i < TAPS + FINE_TAPS; i++) {
      bool fine = i >= TAPS;
      float soft = fine ? 0.8 : wideSoft;
      float n = float(fine ? i - TAPS : i);
      float a = n * 2.39996323;
      float r = fine ? FINE * sqrt((n + 0.5) / float(FINE_TAPS)) : reach * sqrt((n + 0.5) / float(TAPS));
      vec2 uv = vUv + r * vec2(cos(a), sin(a)) * pixel;
      float there = diopters(uv);
      float thereRadius = radius(there);
      nearest = min(nearest, thereRadius);
      widest = max(widest, thereRadius);
      bool behind = there < here - 0.02;
      float own = thereRadius;
      if (behind) thereRadius = hereRadius;
      if ((thereRadius <= FINE) != fine) continue;
      float k = (fine ? fineCell : cell) * share(thereRadius) * smoothstep(-soft, soft, thereRadius - r);
      vec4 color = light(uv, fine ? 0.0 : copy, there);
      if (there > here + 0.02) {
        closeSum += color * k;
        close += k;
      } else if (behind) {
        // Что именно закрыто краем, снимок не знает: берём то, что видно рядом. Резкий фон —
        // совсем рядом, размытый — на всю ширину его размытия.
        float wide = max(4.5, own * 0.8);
        float guess = k * pow(1.0 + r * r / (wide * wide), -2.0);
        openSum += color * guess;
        openTotal += guess;
        open += k;
      } else {
        sum += color * k;
        total += k;
      }
    }
    vec4 result = sum / total;
    if (openTotal > 0.0) result = mix(openSum / openTotal, result, total / (total + open));
    if (close > 0.0) result = mix(result, closeSum / close, min(close, 1.0));
    return result;
  }

  // Насколько точка экрана внутри окна: углы скруглены, край размыт.
  float inWindow() {
    vec2 q = abs(toWindow * (vUv - place)) - halfWindow + corner;
    return 1.0 - smoothstep(-edge, edge, length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - corner);
  }
  // Точка прицела поверх картинки: размытая шире и бледнее.
  vec3 withDot(vec3 color) {
    float wide = length(dotSize), k = dotSize.x * dotSize.x / (wide * wide) * dotLight;
    float r = length((vUv - dotAt) / pixel), soft = max(1.0, min(dotSize.x, dotSize.y));
    float dot = 1.0 - smoothstep(wide - 0.5 * soft, wide + 0.7 * soft, r);
    float halo = 0.10 * exp(-pow(r / (wide * 2.4), 2.0)) + 0.002 * exp(-r / (wide * 9.0));
    return color * (1.0 - 0.9 * dot * k) + vec3(5.0, 0.10, 0.04) * (dot + halo) * k;
  }

  void main() {
    float nearest, widest;
    #ifdef DRAFT
      vec4 color = gather(0, nearest, widest);
      hand = vec4(color.a);
      // Пометка для полного размера: -2 — всё вокруг резкое, -1 — размыто слегка.
      picture = vec4(color.rgb, widest < 0.6 ? -2.0 : widest < FINE ? -1.0 : nearest);
    #else
      vec4 draft = texture2D(tDraft, vUv);
      vec4 mine;
      if (draft.a > ${HALF_IS_ENOUGH.toFixed(1)}) mine = vec4(draft.rgb, texture2D(tHand, vUv).r);
      else if (draft.a < -1.99) mine = light(vUv, 0.0, diopters(vUv));
      else mine = gather(draft.a < -0.99 ? TAPS : 0, nearest, widest);
      vec3 color = mine.rgb;
      if (second.y > 0.0) {
        // Корень примерно соответствует яркости, как её видит глаз: без него слабый
        // светлый образ на тёмном фоне выглядел бы почти настоящим.
        vec3 other = texture2D(tSecond, vUv).rgb;
        float hisHand = texture2D(tSecondHand, vUv).r;
        float share = mix(mix(second.y, second.z, hisHand), mix(second.x, second.y, hisHand), mine.a);
        if (cover > 0.0) {
          float window = cover * inWindow();
          share = mix(share, behindCover, window);
          other = mix(other, min(textureLod(tCrisp, vUv, 0.0).rgb, vec3(30.0)), window * crisp);
        }
        vec3 seen = mix(sqrt(max(color, 0.0)), sqrt(max(other, 0.0)), share);
        color = seen * seen;
      }
      if (dotLight > 0.0) color = withDot(color);
      gl_FragColor = vec4(color, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    #endif
  }
`;

// Снимок сцены одним глазом, черновик размытия и материалы, которые из них делают картинку.
// taps — сколько соседних точек читает размытие.
function makeRetina(camera, taps) {
  const frame = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  frame.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
  const draft = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, count: 2 });
  const hand = draft.textures[1]; // где пистолет и руки: хватает одного байта
  hand.type = THREE.UnsignedByteType;
  hand.format = THREE.RedFormat;
  const value = (v) => ({ value: v });
  const uniforms = {
    tColor: value(frame.texture), tDepth: value(frame.depthTexture), tSecond: value(null), tSecondHand: value(null),
    pixel: value(new THREE.Vector2()), near: value(camera.near), far: value(camera.far),
    focus: value(0.1), blur: value(0), maxRadius: value(1), second: value(new THREE.Vector3()),
    tCrisp: value(null), cover: value(0), behindCover: value(0), crisp: value(0), corner: value(0), edge: value(1), dotLight: value(0), toWindow: value(new THREE.Matrix2()),
    place: value(new THREE.Vector2()), halfWindow: value(new THREE.Vector2()), dotAt: value(new THREE.Vector2()), dotSize: value(new THREE.Vector2(1, 0)),
  };
  const pass = (defines, own, more) => new THREE.ShaderMaterial({
    defines: { TAPS: taps, FINE_TAPS: 32, FINE: '4.0', ...defines },
    uniforms: { ...uniforms, ...own },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: fragment,
    depthTest: false,
    depthWrite: false,
    ...more,
  });
  // В полном размере считается только узкая полоса у краёв, зато там мало точек сразу видно:
  // край идёт полосками. Поэтому точек втрое больше.
  // Черновик не читает сам себя: такую петлю WebGL запрещает.
  return { frame, draft, uniforms, drafting: pass({ DRAFT: '' }, {}, { glslVersion: THREE.GLSL3 }), final: pass({ TAPS: taps * 3 }, { tDraft: value(draft.texture), tHand: value(hand) }), width: 4 };
}

export class Eye {
  constructor(canvas, params) {
    this.p = params;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.95;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.camera = new THREE.PerspectiveCamera(20, 1, 0.08, 40);
    this.camera.rotation.order = 'YXZ';
    this.secondCamera = this.camera.clone();
    this.main = makeRetina(this.camera, handheld ? 28 : 64);
    // Второй образ приглушён: ему хватает половинного размера и одного черновика.
    this.other = makeRetina(this.camera, handheld ? 16 : 32);
    [this.main.uniforms.tSecond.value, this.main.uniforms.tSecondHand.value] = this.other.draft.textures;
    this.main.uniforms.tCrisp.value = this.other.frame.texture;
    this.covered = false; // смотрят через заклеенный коллиматор

    this.screen = new THREE.Scene();
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.main.final);
    this.quad.frustumCulled = false;
    this.screen.add(this.quad);
    this.flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.focus = 0.1;
    this.converge = 0.1;
    this.fov = 30;
    this.openness = 0; // 0 — второй глаз прикрыт, 1 — открыт
    this.side = -1;
    this.ratio = handheld ? 1.5 : 2; // не больше стольких точек на пиксель страницы
    this.lift = 0; // на какую долю высоты прицел выше середины экрана
    this.resize();
  }

  resize() {
    const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.ratio));
    this.renderer.setSize(w, h, false);
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const fit = (retina, shot, draft) => {
      const part = (k) => [Math.max(1, Math.round(size.x * k)), Math.max(1, Math.round(size.y * k))];
      const [x, y] = part(shot);
      retina.frame.setSize(x, y);
      retina.draft.setSize(...part(draft));
      retina.uniforms.pixel.value.set(1 / x, 1 / y);
      retina.width = x;
    };
    fit(this.main, 1, 0.5);
    fit(this.other, this.covered ? 1 : 0.5, 0.5); // мишень в заклеенном окне видит второй глаз: ей нужен полный размер
    this.camera.aspect = w / h;
    // На вертикальном экране телефона низ занят пальцами: прицел поднимаем.
    this.lift = handheld && h > w ? 0.15 : 0;
    if (this.lift) this.camera.setViewOffset(w, h, 0, h * this.lift, w, h);
    else this.camera.clearViewOffset();
  }

  // focus — на какой дальности резко, диоптрии; converge — на какой сведены глаза, диоптрии: там
  // предмет не двоится. Обычно это одно и то же. at — точка, на которую глаза сведены; fov — угол обзора
  // по ширине, градусы; eyes — 'one', 'right' или 'left' (какой глаз ведущий);
  // ghost — насколько заметен образ второго глаза: 0 — не виден, 1 — так же силён, как образ ведущего; cover — заклеенное стекло прицела, если оно есть.
  render(scene, { focus, converge = focus, at, fov, eyes, ghost, cover = null }, dt) {
    if (this.covered !== Boolean(cover)) {
      this.covered = Boolean(cover);
      this.resize();
    }
    const toward = (from, to, time) => from + (to - from) * Math.min(1, dt / time);
    this.focus = toward(this.focus, focus, 0.12);
    this.converge = toward(this.converge, converge, 0.12);
    this.fov = toward(this.fov, fov, 0.15);
    this.openness = toward(this.openness, eyes === 'one' ? 0 : 1, 0.09);
    // Второй глаз — слева от правого ведущего и справа от левого.
    if (eyes !== 'one') this.side = eyes === 'right' ? -1 : 1;

    const halfWidth = Math.tan((this.fov * Math.PI) / 360);
    this.camera.fov = (2 * Math.atan(halfWidth / this.camera.aspect) * 180) / Math.PI;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();

    const both = this.openness > 0.01;
    this.renderer.shadowMap.autoUpdate = true;
    this.#capture(scene, this.camera, this.main, halfWidth);
    if (both) {
      this.renderer.shadowMap.autoUpdate = false; // тени те же, второй раз не считаем
      this.#aimSecond(at);
      this.#capture(scene, this.secondCamera, this.other, halfWidth);
    }
    const { mine, same, his } = shares(ghost, this.p.through);
    this.main.uniforms.second.value.set(mine, same, his).multiplyScalar(both ? this.openness : 0);
    this.main.uniforms.behindCover.value = both ? 1 - (1 - ghost * this.openness) ** this.p.takesOver : 0;
    this.#lookInto(cover, halfWidth);
    this.#pass(this.main.final, null);
  }

  // Поворачивает второй глаз так, чтобы точка, на которой сведены глаза, была видна там же, где первому.
  #aimSecond(at) {
    const camera = this.secondCamera;
    const shift = this.side * this.p.apart;
    const p = at.clone().applyMatrix4(this.camera.matrixWorldInverse);
    const across = p.x / -p.z;
    const depth = 1 / this.converge;
    const turn = Math.atan(across - shift / depth) - Math.atan(across);
    camera.projectionMatrix.copy(this.camera.projectionMatrix);
    camera.projectionMatrixInverse.copy(this.camera.projectionMatrixInverse);
    camera.position.copy(this.camera.position).add(new THREE.Vector3(shift, 0, 0).applyQuaternion(this.camera.quaternion));
    camera.quaternion.copy(this.camera.quaternion).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -turn));
    camera.updateMatrixWorld();
  }

  // Где на экране заклеенное окно и точка в нём. Точка — свет, собранный в пучок вдоль оси прицела, поэтому
  // видна в той стороне, куда смотрит эта ось, и для глаза она бесконечно далеко.
  #lookInto(glass, halfWidth) {
    const u = this.main.uniforms;
    u.cover.value = u.dotLight.value = 0;
    if (!glass) return;
    const { width, height, corner, moa } = glass.userData;
    const pupil = this.p.pupilOne + (this.p.pupilBoth - this.p.pupilOne) * this.openness;
    const [x, y, back] = [0, 1, 2].map((i) => new THREE.Vector3().setFromMatrixColumn(glass.matrixWorld, i));
    const middle = new THREE.Vector3().setFromMatrixPosition(glass.matrixWorld);
    const ray = middle.clone().sub(this.camera.position), away = ray.length();
    const slant = ray.angleTo(back.clone().negate());
    if (slant > 0.35) return;
    const onScreen = (p) => {
      const q = p.project(this.camera);
      return new THREE.Vector2(q.x / 2 + 0.5, q.y / 2 + 0.5);
    };
    const w = width / 2, h = height / 2;
    u.place.value.copy(onScreen(middle.clone()));
    const ex = onScreen(middle.clone().addScaledVector(x, w)).sub(u.place.value).divideScalar(w);
    const ey = onScreen(middle.clone().addScaledVector(y, h)).sub(u.place.value).divideScalar(h);
    const area = ex.x * ey.y - ey.x * ex.y;
    u.toWindow.value.set(ey.y / area, -ey.x / area, -ex.y / area, ex.x / area);
    u.halfWindow.value.set(w, h);
    u.corner.value = corner;
    u.edge.value = Math.max(2e-4, (pupil / 2) * Math.abs(1 - this.focus * away));
    u.cover.value = 1 - THREE.MathUtils.smoothstep(slant, 0.15, 0.35);
    u.crisp.value = 1 - THREE.MathUtils.smoothstep(this.focus, 0.3, 0.6);

    u.dotAt.value.copy(onScreen(this.camera.position.clone().addScaledVector(back, -100)));
    u.dotSize.value.set((moa / 2) * (this.main.width / 2 / halfWidth), this.focus * u.blur.value);
    // У края окна зрачок закрыт рамкой наполовину, дальше точки не видно.
    const at = u.dotAt.value.clone().sub(u.place.value);
    const inside = (v, half) => Math.max(0, Math.min(1, (half - Math.abs(v)) / pupil + 0.5));
    u.dotLight.value = inside((ey.y * at.x - ey.x * at.y) / area, w) * inside((ex.x * at.y - ex.y * at.x) / area, h);
  }

  // Кружок размытия на такой дальности, точек экрана.
  blurAt(distance) {
    return Math.abs(this.focus - 1 / distance) * this.main.uniforms.blur.value;
  }

  #capture(scene, camera, retina, halfWidth) {
    const pupil = this.p.pupilOne + (this.p.pupilBoth - this.p.pupilOne) * this.openness;
    const u = retina.uniforms;
    u.focus.value = this.focus;
    u.blur.value = (pupil * (retina.width / 2 / halfWidth)) / 2;
    u.maxRadius.value = Math.min(18, Math.max(1.5, u.blur.value * 1.45));
    this.renderer.setRenderTarget(retina.frame);
    this.renderer.render(scene, camera);
    this.#pass(retina.drafting, retina.draft);
  }

  #pass(material, target) {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.screen, this.flat);
  }
}
