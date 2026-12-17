import * as T from 'three';
import {Sky} from 'three/addons/objects/Sky.js';
import {hexToRgb} from './lighting.js';

// three's Sky only knows one blue gradient. This keeps its scattering model and adds what a time-of-day sky needs:
// a haze band towards the horizon (shared with the fog colour), a soft glow around the sun, and a proper sun disc
// in plain colour instead of the stock disc, which would be multiplied by the blue tint.
export const SKY_SHADER_VERSION='sky-gradient-v2';

export function patchSkyFragment(source,{reflection=false}={}){
 const declarations=`uniform vec3 skyTint;uniform vec3 horizonColor;uniform vec2 hazeParams;uniform vec3 glowColor;uniform vec2 glowParams;uniform vec3 discColor;
${reflection?'uniform vec3 cardGain;uniform vec3 keyCardColor;uniform vec3 fillCardColor;':''}
varying vec3 vWorldPosition;`;
 // Feathered light cards only in the probe, not painted into the visible sky. Align the key with the
 // sun in azimuth, and use a broader, cooler fill off to the side and a low horizon strip.
 const cards=reflection?`
			vec2 heading=direction.xz*inversesqrt(max(dot(direction.xz,direction.xz),0.0001));
			vec2 keyHeading=normalize(vSunDirection.xz);
			vec2 fillHeading=vec2(keyHeading.y,-keyHeading.x);
			float keyHeight=(direction.y-0.42)*6.0;
			float fillHeight=(direction.y-0.60)*4.0;
			float keyCard=pow(max(dot(heading,keyHeading),0.0),5.0)*exp(-keyHeight*keyHeight);
			float fillCard=pow(max(dot(heading,fillHeading),0.0),3.0)*exp(-fillHeight*fillHeight);
			float horizonCard=exp(-14.0*abs(direction.y-0.045));
			skyCol+=keyCardColor*(cardGain.x*keyCard)+fillCardColor*(cardGain.y*fillCard+cardGain.z*horizonCard);`:'';
 const composite=`vec3 skyCol=retColor*skyTint;
			float haze=clamp(pow(1.0-clamp(direction.y,0.0,1.0),hazeParams.y)*hazeParams.x,0.0,1.0);
			skyCol=mix(skyCol,horizonColor,haze);
			float sunCos=max(dot(direction,vSunDirection),0.0);
			skyCol+=glowColor*(glowParams.x*pow(sunCos,5.0)+glowParams.y*pow(sunCos,90.0));
			skyCol+=discColor*smoothstep(0.999955,0.999975,sunCos);${cards}
			gl_FragColor = vec4( skyCol, 1.0 );`;
 return source
  .replace('varying vec3 vWorldPosition;',declarations)
  .replace('L0 += ( vSunE * 19000.0 * Fex ) * sundisk;','')
  .replace('gl_FragColor = vec4( retColor, 1.0 );',composite);
}

export function createSky({reflection=false}={}){
 const sky=new Sky();
 sky.scale.setScalar(200000);sky.renderOrder=-1000;
 const u=sky.material.uniforms;
 u.skyTint={value:new T.Vector3(1,1,1)};
 u.horizonColor={value:new T.Vector3(.7,.8,.9)};
 u.hazeParams={value:new T.Vector2(.9,3.4)};
 u.glowColor={value:new T.Vector3()};u.glowParams={value:new T.Vector2()};
 u.discColor={value:new T.Vector3()};
 if(reflection){
  u.cardGain={value:new T.Vector3()};
  u.keyCardColor={value:new T.Color()};u.fillCardColor={value:new T.Color()};
 }
 sky.material.fragmentShader=patchSkyFragment(sky.material.fragmentShader,{reflection});
 sky.material.customProgramCacheKey=()=>reflection?`${SKY_SHADER_VERSION}-reflection`:SKY_SHADER_VERSION;
 sky.material.needsUpdate=true;
 return sky;
}

// `horizon` is the pre-tone-mapping colour (see lighting.js). `discScale` lets the reflection probe use a gentler sun.
export function applySkyPreset(sky,preset,horizon,sunDirection,{discScale=1,tintMix=1}={}){
 const u=sky.material.uniforms,s=preset.sky;
 u.turbidity.value=s.turbidity;u.rayleigh.value=s.rayleigh;u.mieCoefficient.value=s.mie;u.mieDirectionalG.value=s.mieG;
 u.skyTint.value.set(...s.tint.map(c=>1+(c-1)*tintMix));
 u.horizonColor.value.set(...horizon);
 u.hazeParams.value.set(s.haze,s.hazePower);
 u.glowColor.value.set(...hexToRgb(s.glow).map(c=>c*c));
 u.glowParams.value.set(s.glowWide,s.glowTight);
 u.discColor.value.set(...hexToRgb(s.disc).map(c=>c*c*s.discPower*discScale));
 u.sunPosition.value.copy(sunDirection);
 if(u.cardGain){
  u.cardGain.value.set(...preset.detail.cards);
  u.keyCardColor.value.setHex(preset.sunColor).lerp(new T.Color(0xffffff),.4);
  u.fillCardColor.value.setHex(preset.hemiSky);
 }
}
