// Test-integration performance profile for the Xi'an Y-20. Public figures from published
// references: MTOW 220 t, length 47 m, wingspan 50 m, height 14.9 m, four WS-20 engines of about
// 133 kN each. Wing area, landing mass, lift and drag are estimates, not measured data.
import {AIRCRAFT} from './flight/constants.js';

export const Y20={
 ...AIRCRAFT,
 mass:220000, landingMass:180000, wingArea:330, wingSpan:50, chord:6.6,
 engines:4, engineThrust:133000,
 cleanLiftAtZero:.18, liftSlope:4.8, cleanMaxLift:1.5, cleanStallAngle:15,
 flapLiftGain:1, flapMaxLiftGain:.95, flapStallAngleGain:1.5,
 oswald:.76, cd0:.024, gearDrag:.02,
 cmAlpha:-1.3, cmElevator:.6, cmPitchRate:-38, clAileron:.04,
 pitchInertia:5.5e7, rollInertia:1.6e7,
 vmo:175, mmo:.78, maxAltitude:12000,
};
