// Dyed card in linear colour. The original Tripo albedo supplies the shapes
// of the muzzle, markings, eyes and nose on each figurine.
export const figurePaper={
  fox:[.65,.147,.046],
  deer:[.44,.165,.065],
  hedgehog:[.27,.122,.062],
};

const varyings=`
  #ifdef CUT_PAPER
    varying vec3 paperFaceAxis;
    varying float paperDepth;
  #endif`;

export function figurePaperCode(stage) {
  if (stage==='vertex') return {
    CUSTOM_VERTEX_DEFINITIONS:varyings+`
      #ifdef CUT_PAPER
        uniform vec2 paperFigureBounds;
      #endif`,
    CUSTOM_VERTEX_MAIN_END:`
      #ifdef CUT_PAPER
        paperDepth=(position.z-paperFigureBounds.x)*paperFigureBounds.y;
        paperFaceAxis=normalize(finalWorld[2].xyz);
      #endif`,
  };
  return {
    CUSTOM_FRAGMENT_DEFINITIONS:varyings+`
      #ifdef CUT_PAPER
        uniform vec3 paperFigureInk;
      #endif`,
    CUSTOM_FRAGMENT_BEFORE_LIGHTS:`
      #if defined(CUT_PAPER) && defined(ALBEDO)
        vec3 pigment=albedoTexture.rgb;
        #ifndef GAMMAALBEDO
          pigment=toGammaSpace(pigment);
        #endif
        // A warm shadow on the white bib is still ivory stock. Separate the sheets
        // by hue before lighting so the same markings survive a move into lamplight.
        float creamRatio=pigment.b/max(.04,pigment.r);
        float cream=smoothstep(.48,.64,creamRatio)*smoothstep(.20,.42,pigment.r);
        // On the scans, eyes and noses are warm brown like parts of the coat,
        // but their original varnish is much smoother. Use it as an ink mask.
        float ink=1.-smoothstep(.45,.65,pigment.r);
        #if defined(REFLECTIVITY) && defined(ROUGHNESSSTOREINMETALMAPGREEN)
          float varnish=TEXRD(reflectivitySampler,vReflectivityUV+uvOffset).g;
          ink*=1.-smoothstep(.50,.64,varnish);
        #endif
        float darkerDye=1.-smoothstep(.41,.61,pigment.r);
        vec3 stock=paperFigureInk*mix(1.08,.68,darkerDye);
        stock=mix(stock,vec3(.85,.74,.54),cream);
        stock=mix(stock,vec3(.041,.028,.026),ink);

        vec3 axis=normalize(paperFaceAxis);
        float facing=dot(geometricNormalW,axis);
        float face=smoothstep(.27,.82,abs(facing));
        vec3 broadFace=normalize(mix(geometricNormalW,sign(facing)*axis,.62*face));

        // Each pale patch is a slip of paper on top of the dyed sheet.
        // Convert its thickness gradient into a world-space bevel so Babylon
        // lights it from the window or the actual position of the desk lamp.
        float relief=.0065*cream+.003*ink;
        vec3 dx=dFdx(vPositionW),dy=dFdy(vPositionW);
        vec3 tx=cross(dy,geometricNormalW),ty=cross(geometricNormalW,dx);
        float det=dot(dx,tx);
        vec3 slope=(dFdx(relief)*tx+dFdy(relief)*ty)*sign(det)/max(abs(det),1.e-10);
        normalW=normalize(broadFace-slope/max(1.,length(slope)));
        float overlap=4.*cream*(1.-cream)*(1.-ink);
        stock*=1.-.34*overlap;

        // Exposed edges show a stack of cut sheets. Keep the plies fixed in
        // the figurine's local frame and integrate narrow joins at a distance.
        float layer=paperDepth*9.;
        float width=max(.015,fwidth(layer));
        float join=abs(fract(layer+.5)-.5);
        float seam=1.-smoothstep(.024,.074+.45*width,join);
        float fibre=1.-smoothstep(.035,.11+.45*width,abs(fract(layer+.38)-.5));
        float edge=(1.-smoothstep(.19,.62,abs(facing)))*(1.-smoothstep(.20,.8,width));
        edge*=(1.-.9*ink)*(1.-.62*cream);
        vec3 cutEdge=mix(stock,vec3(.55,.34,.17),.38);
        cutEdge=mix(cutEdge,vec3(.76,.55,.31),.58*fibre)*(1.-.39*seam);
        surfaceAlbedo=mix(stock,cutEdge,edge);
      #endif`,
    CUSTOM_FRAGMENT_UPDATE_METALLICROUGHNESS:`
      #ifdef CUT_PAPER
        metallicRoughness=vec2(0.,.98);
      #endif`,
  };
}
