import { Color } from 'three'
import type { Signature } from '../sim/types.ts'

function finish(
  [shadow, light, accent, inlay]: [number, number, number, number],
  [roughness, scatter, polish]: [number, number, number],
) {
  return {
    low: new Color(shadow),
    high: new Color(light),
    detail: new Color(accent),
    inlay: new Color(inlay),
    roughness,
    scatter,
    polish,
  }
}

export const signatureFinishes = {
  pondSovereign: finish([0x064b5b, 0x45e6ad, 0xff789c, 0xffdf75], [0.29, 0.49, 0.58]),
  starCourier: finish([0x202461, 0x448fff, 0x70ecff, 0xffce51], [0.43, 0.64, 0.34]),
  gildedTitan: finish([0x8d3810, 0xffc241, 0x802035, 0xffef9f], [0.25, 0.16, 0.92]),
  frostByte: finish([0x12285c, 0x387ec7, 0x896bff, 0x7fffff], [0.23, 0.41, 0.73]),
  moonPhantom: finish([0x231944, 0x985dd6, 0x533c99, 0xc4eeff], [0.52, 0.66, 0.24]),
  celestialOracle: finish([0x39216f, 0xf181ac, 0x6665df, 0xffdd87], [0.33, 0.42, 0.53]),
} satisfies Record<Signature, ReturnType<typeof finish>>

// Standing bind heights. The caller uses the same inlay coverage for the
// polished surface and its colour, even when a custom dye covers the field.
export const signatureShader = /* glsl */ `
  // Differentiate the signed coordinate before folding it across the line.
  // Filtering both edges preserves the authored falloff up close and lets a
  // subpixel stripe lose opacity instead of growing into a solid pixel.
  float sigBand(float d, float inner, float outer) {
    float radius = 0.5 * (inner + outer);
    float aa = max(0.5 * (outer - inner), 0.6 * fwidth(d));
    return smoothstep(-radius - aa, -radius + aa, d)
         - smoothstep( radius - aa,  radius + aa, d);
  }

  float sigLine(float d, float width) {
    return sigBand(d, 0.32 * width, width);
  }

  float sigPair(float d, float offset, float width) {
    return max(sigLine(d - offset, width), sigLine(d + offset, width));
  }

  float sigDiamond(float x, float y) {
    return min(sigBand(x + y, 0.54, 1.0), sigBand(x - y, 0.54, 1.0));
  }

  // Sine and cosine of the azimuth without a wrap seam. Face forward on axis.
  vec2 sigBearing(vec2 v) {
    return normalize(dot(v, v) > 0.0 ? v : vec2(0.0, 1.0));
  }

  vec2 sigDoubleAngle(vec2 v) {
    return vec2(2.0 * v.x * v.y, v.y * v.y - v.x * v.x);
  }

  // Approach the mean coverage of one cycle before the repeats alias.
  float sigRepeat(float value, float phase, float mean) {
    return mix(value, mean, smoothstep(1.57, 3.14, fwidth(phase)));
  }

  float coatSignature(vec3 p, out vec3 field) {
    float x = p.x, y = p.y, z = p.z;
    float u = abs(x);

    if (uSigKind == 1) {
      // Pond Sovereign: offset rows of lotus petals and paired wrist edges.
      vec2 bearing = sigBearing(vec2(x, z - 0.014));
      vec2 petals = abs(sigDoubleAngle(sigDoubleAngle(bearing)));
      float crown = 0.55 + 0.135 * (1.0 - petals.x);
      float hem = 0.38 + 0.108 * (1.0 - petals.y);
      float wrist = u - 0.422 + 0.24 * z;
      field = mix(uSigLow, uSigHigh, smoothstep(-0.05, 0.21, y - crown));
      float lotus = (1.0 - smoothstep(0.0, 0.08, y - hem)) * smoothstep(0.22, 0.36, y);
      field = mix(field, uSigDetail, lotus);
      float edge = max(sigLine(y - crown, 0.026), sigLine(y - hem, 0.021));
      return max(edge * (1.0 - smoothstep(0.22, 0.32, u)), sigPair(wrist, 0.023, 0.012));
    }

    if (uSigKind == 2) {
      // Star Courier: curved contrails, forehead and saddle stars, and cuffs.
      float trail = y - 0.387 + 0.25 * z + 0.06 * cos(8.0 * z);
      float flank = 1.0 - smoothstep(0.11, 0.29, z);
      field = mix(uSigLow, uSigHigh, smoothstep(0.25, 0.9, y));
      field = mix(field, uSigDetail, flank * sigLine(trail + 0.07, 0.045));
      float star = max(
        sigDiamond(x / 0.076, (y - 0.896) / 0.105) * smoothstep(0.25, 0.33, z),
        sigDiamond(x / 0.148, (z + 0.14) / 0.21) * smoothstep(0.44, 0.54, y)
      );
      float cuff = sigLine(u - 0.205 + 0.22 * (z - 0.24), 0.024) * smoothstep(0.76, 0.83, y);
      return max(max(star, cuff), flank * sigLine(trail, 0.041));
    }

    if (uSigKind == 3) {
      // Gilded Titan: stacked chevrons and forearm bracers.
      float plate = y - 0.52 - 0.39 * u + 0.12 * z;
      float bracer = y - 0.25 + 0.28 * u;
      float phase = 19.0 * plate;
      float gold = sigRepeat(smoothstep(-0.9, 0.8, cos(phase)), phase, 0.5175);
      field = mix(uSigLow, uSigHigh, 0.28 + 0.72 * gold);
      field = mix(field, uSigDetail, max(sigLine(plate, 0.065), sigLine(bracer, 0.061)));
      return max(sigPair(plate, 0.054, 0.021), sigPair(bracer, 0.054, 0.018));
    }

    if (uSigKind == 4) {
      // Frost Byte: bent circuit traces ending in square pads.
      float trace = y - 0.415 - clamp(z + 0.18, 0.0, 0.113) + 0.28 * u;
      float pad = min(sigLine(z + 0.214, 0.055), sigLine(trace, 0.055));
      float ear = y - 0.887 - 0.48 * (u - 0.145);
      float frost = smoothstep(0.13, 0.65, y) * (1.0 - smoothstep(0.62, 0.83, y));
      field = mix(uSigLow, uSigHigh, frost);
      field = mix(field, uSigDetail, sigLine(trace - 0.093, 0.043));
      return max(max(sigLine(trace, 0.024), pad), sigLine(ear, 0.019));
    }

    if (uSigKind == 5) {
      // Moon Phantom: cheek crescents and curled stripes over the rump and tail.
      vec2 cheek = vec2(u - 0.293, y - 0.425);
      float disc = sigBand(length(cheek), 0.105, 0.163);
      float cut = 1.0 - sigBand(length(cheek - vec2(0.063, -0.046)), 0.087, 0.145);
      float phase = 26.0 * (z - 0.25 * u) + 3.0 * y;
      float stripe = sigRepeat(smoothstep(0.0, 0.86, cos(phase)), phase, 0.3546);
      field = mix(uSigLow, uSigHigh, smoothstep(0.1, 0.86, y));
      field = mix(field, uSigDetail, stripe * (1.0 - smoothstep(-0.12, 0.23, z)));
      return max(disc * cut * smoothstep(0.11, 0.3, z), sigDiamond(x / 0.092, (y - 0.86) / 0.079));
    }

    if (uSigKind == 6) {
      // Celestial Oracle: tilted orbits and a constellation along the tail.
      float tilt = 0.118 * dot(sigBearing(p.xz), vec2(cos(0.42), sin(0.42)));
      field = mix(uSigLow, uSigHigh, smoothstep(0.23, 0.94, y));
      field = mix(field, uSigDetail, smoothstep(-0.1, 0.15, z - 0.35 * y + 0.16));
      float phase = 23.0 * (x - z);
      // The two sides of the sine wave give two nodes per cycle.
      float nodes = sigRepeat(sigLine(sin(phase), 0.59), 2.0 * phase, 0.2559);
      return max(sigPair(y - 0.65, tilt, 0.033), nodes * (1.0 - smoothstep(-0.24, -0.11, z)));
    }

    field = uSigLow;
    return 0.0;
  }
`
