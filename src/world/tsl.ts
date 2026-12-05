// three.js's shader-building functions (TSL), without their strict types. The typings can't follow
// most node maths, so shader code is checked by running it (npm run screens) instead.
import * as TSL from 'three/tsl';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const T: any = TSL;
