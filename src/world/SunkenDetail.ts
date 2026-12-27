// The masonry and carved timber record the same old flood. Keep the salt
// deposit above the darker film and let the existing stone grain break it up.
export const floodLevel = 0.46;
export const floodMarkGlsl = /* glsl */ `
  if (vWallWear.x > 2.5) {
    float dy = y - ${floodLevel} + .09*(streak-.5) + .065*(bfMacro-.5);
    float crust = (1.-smoothstep(.012,.056,abs(dy))) * smoothstep(.16,.68,streak);
    float wet = 1.-smoothstep(-.13,.014,dy);
    diffuseColor.rgb *= vec3(1.) - vec3(.58,.33,.45)*wet + vec3(1.54,.95,.53)*crust;
  }
`;
