// Aircraft performance profile selection shared by airborne and ground physics.
import {AIRCRAFT} from './constants.js';
import {CONCORDE} from '../concorde-flight.js';
import {Y20} from '../y20-flight.js';

export function profileFor(type){
 if(type==='concorde')return CONCORDE;
 if(type==='y20')return Y20;
 return AIRCRAFT;
}
