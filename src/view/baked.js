import * as THREE from 'three';

// Свет зала посчитан заранее и лежит в картинке. Здесь он накладывается на материал:
// картинка хранит корень яркости; рельеф фактуры наклоняет поверхность к лампам или от них;
// отражения слабеют там, где темно. Подвижный свет (вспышка) добавляется сверху, а лампа над
// стрелком — нет: в запечённом свете она уже есть.
const LIGHTS = THREE.ShaderChunk.lights_fragment_begin.replace('( NUM_DIR_LIGHTS > 0 )', '( 0 > 1 )');

// Насколько ярко сейчас в зале: 1 — весь свет, меньше — приглушён.
export const hallLevel = { value: 1 };

const MAPS = /* glsl */ `
  vec3 baked = texture2D(lightMap, vLightMapUv).rgb;
  baked *= baked * lightMapIntensity;
  vec3 toLight = normalize((viewMatrix * vec4(0.0, mix(0.9, 0.45, vAway), mix(0.25, 0.9, vAway), 0.0)).xyz);
  baked *= clamp(1.0 + 1.5 * (dot(geometryNormal, toLight) - dot(nonPerturbedNormal, toLight)), 0.25, 2.2);
  irradiance += baked * hallLevel;
  #if defined(USE_ENVMAP) && defined(RE_IndirectSpecular)
    radiance += getIBLRadiance(geometryViewDir, geometryNormal, material.roughness) * min(dot(baked, vec3(0.333)) * usual, 1.6);
  #endif
`;

// average — средняя освещённость там, где снимались отражения.
export function useBakedLight(material, average) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.usual = { value: 1 / average };
    shader.uniforms.hallLevel = hallLevel;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vAway;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvAway = smoothstep(3.5, 6.0, -(modelMatrix * vec4(transformed, 1.0)).z);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vAway;\nuniform float usual, hallLevel;')
      .replace('#include <lights_fragment_begin>', LIGHTS)
      .replace('#include <lights_fragment_maps>', MAPS);
  };
  material.customProgramCacheKey = () => 'baked';
  return material;
}
