// Rest-space prints. Only the uniform kind selects a branch containing derivatives.
export const printShader = /* glsl */ `
  // Filter the two edges separately so a subpixel stroke loses coverage.
  float coatBand(float d, float radius, float feather) {
    float w = max(feather, .6 * fwidth(d));
    return smoothstep(-w, w, d + radius) - smoothstep(-w, w, d - radius);
  }

  vec3 coatPrint(vec3 p, float nz) {
    float x = p.x, y = p.y, z = p.z;
    vec3 low = uCoatLow, high = uCoatHigh;
    if (uCoatKind <= 4) { // Roast, sesame, matcha, berry
      return mix(low, high, smoothstep(.12, .94, y));
    }
    if (uCoatKind == 5) { // Gold
      float phase = 13. * y + 6. * x - 3. * z;
      float gleam = mix(smoothstep(-.8, .93, sin(phase)), .477, smoothstep(1., 3.14, fwidth(phase)));
      return mix(low, high, .14 + .34 * y + .52 * gleam);
    }
    if (uCoatKind == 6) { // Porcelain
      float wave = .51 + .083 * sin(18. * x + 9. * z + 1.2 * sin(18. * z - 6. * y));
      float borders = coatBand(abs(y - .53) - .30, .033, .014);
      return mix(low, high, max(borders, coatBand(y - wave, .033, .014)));
    }
    if (uCoatKind == 7) { // Cow
      float spotField = sin(19. * x + 2. * sin(8. * y + 11. * z))
                      + cos(18. * y - 7. * z + sin(24. * x))
                      + .66 * sin(16. * z - 8. * x + 4. * y)
                      + .23 * cos(39. * y + 28. * z);
      float w = max(fwidth(spotField), .001);
      return mix(low, high, smoothstep(.41 - w, .41 + w, spotField));
    }
    // As the phases get too wide to resolve, fade traces, stars and rays
    // to their average coverage over a period (.093, .0126 and .247).
    if (uCoatKind == 8) { // Cyber
      float rim = coatBand(nz, .37, .21);
      float phase = 10. * y + 4. * x - 2. * z;
      float trace = coatBand(sin(phase), .145, .095);
      trace = mix(trace, .093, smoothstep(1., 3., fwidth(phase)));
      float side = smoothstep(.42, .64, y - .52 * x);
      return mix(uCoatAccent, mix(low, high, side), max(rim, trace));
    }
    if (uCoatKind == 9) { // Starlight
      float sky = smoothstep(.12, .95, y + .11 * sin(9. * x + 4. * z));
      vec3 phase = vec3(55. * x + 18. * z, 58. * y - 19. * x, 54. * z - 21. * y);
      float light = sin(phase.x) * sin(phase.y) * cos(phase.z);
      // The product flattens at each centre. Measure the unwrapped phases
      // instead and blend unresolved points into their mean sky contribution.
      vec3 span = fwidth(phase);
      float footprint = max(span.x, max(span.y, span.z));
      float w = clamp(.27 * footprint, .0625, .245);
      float point = smoothstep(.9025 - w, .9025 + w, abs(light));
      vec3 star = light > 0. ? uCoatDetail : uCoatAccent;
      vec3 base = mix(low, high, sky);
      vec3 mean = mix(base, .5 * (uCoatDetail + uCoatAccent), .0126);
      return mix(mix(base, star, point), mean, smoothstep(.48, 1.65, footprint));
    }
    if (uCoatKind == 10) { // Ink
      float wash = y + .1 * sin(12. * x + 5. * z) + .042 * cos(24. * z + 11. * y) + .13 * x;
      float stroke = y - .63 - .24 * x - .042 * sin(9. * z + 7. * x);
      float ink = coatBand(stroke, .0215, .0125) * smoothstep(-.14, .04, x);
      return mix(mix(low, high, smoothstep(.23, .73, wash)), uCoatAccent, ink);
    }
    if (uCoatKind == 11) { // First light
      float altitude = y - (.34 + .06 * cos(9. * x + 4. * z));
      vec2 delta = vec2(x, altitude);
      float sun = length(delta);
      // cos(12 * angle) via double and triple angles, including a safe
      // denominator inside the solid disc. Filter before the rays repeat.
      float r2 = max(dot(delta, delta), .01);
      float c2 = (altitude * altitude - x * x) / r2;
      float c4 = 2. * c2 * c2 - 1.;
      float rays = c4 * (4. * c4 * c4 - 3.);
      float span = 12. * dot(abs(delta.yx), fwidth(delta)) / r2;
      float w = clamp(.4 * span, .235, .68);
      float fan = smoothstep(.705 - w, .705 + w, rays);
      fan = mix(fan, .247, smoothstep(1., 3., span)) * (1. - smoothstep(.18, .46, sun));
      float discAA = max(.019, .6 * fwidth(sun));
      float disc = 1. - smoothstep(.148 - discAA, .148 + discAA, sun);
      float horizon = coatBand(altitude, .021, .012);
      float dawn = max(horizon, smoothstep(-.04, 0., altitude) * max(fan, disc));
      return mix(mix(low, high, smoothstep(-.18, .29, altitude)), uCoatAccent, dawn);
    }
    // Silver mist
    float cloud = y + .083 * sin(12. * x - 6. * z + .78 * sin(23. * z));
    float ribbon = abs(cloud - .48) - .152;
    vec3 mist = mix(low, high, smoothstep(.14, .87, cloud));
    mist = mix(mist, uCoatAccent, .59 * coatBand(ribbon, .0585, .0345));
    return mix(mist, uCoatDetail, coatBand(ribbon, .020, .009));
  }
`
