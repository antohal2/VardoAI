import {realpathSync} from 'node:fs';
import {tmpdir} from 'node:os';
// Project roots reject symlink components, including macOS /var and /tmp.
export const fixtureRoot=realpathSync(tmpdir());
