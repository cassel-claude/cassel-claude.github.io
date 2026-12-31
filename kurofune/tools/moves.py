"""Cuts whole-body moves out of the motion capture library: a fighting stance, two strikes, a lunge, a fall and getting up again.

  python tools/moves.py cmu_2020_dfe3e9e0.h5 humanoid_CMU_V2020.xml rig.json js/moves.js

Same library, same skeleton file and same fitting as gait.py; see there. The arms are kept, but in a fight the game moves them
itself, because the people recorded were boxing and their hands were empty.
"""
import base64, json, sys
import h5py, mujoco, numpy as np
from scipy.ndimage import gaussian_filter1d
from scipy.spatial.transform import Rotation as Ro
from gait import MAP, SEG, quat, turn

# name: recording, which frames, the direction struck at (degrees, in the recording's own room), keep every nth frame
CLIPS = dict(ready=('CMU_056_08', range(138, 146), -38, 2), right=('CMU_056_08', range(142, 170), -38, 1), left=('CMU_056_08', range(163, 188), -38, 1), over=('CMU_056_08', range(182, 206), -38, 1),
             lunge=('CMU_056_05', range(1290, 1330), -60, 1), fall=('CMU_140_08', range(236, 8, -1), -97, 2), rise=('CMU_140_08', range(8, 240), -97, 3), fore=('CMU_140_02', range(204, 20, -1), -83, 2))

def main(h5, xml, rigfile, out):
    F = h5py.File(h5, 'r'); m = mujoco.MjModel.from_xml_path(xml); d = mujoco.MjData(m); mujoco.mj_kinematics(m, d)
    ix = {m.body(i).name: i - 1 for i in range(1, m.nbody)}; rest = quat(d.xquat[1:].copy()); rp = d.xpos[1:].copy()
    rig = json.load(open(rigfile)); bones = rig['bones'][:19]; parent = rig['parent']; J = {b: np.array(rig['J']['pilot'][i]) for i, b in enumerate(rig['bones'])}
    C = {b: Ro.identity() for b in MAP}
    for b, (kid, ck) in SEG.items(): C[b] = turn(J[kid] - J[b], rp[ix[ck]] - rp[ix[MAP[b]]])
    for s in 'LR': C['hand' + s] = C['fore' + s]
    leg = lambda j, a, b, c: np.linalg.norm(j[a] - j[b]) + np.linalg.norm(j[b] - j[c]); mine = leg(J, 'thighL', 'calfL', 'footL'); info, data = {}, []; at0 = 0
    for name, (rec, frames, aim, nth) in CLIPS.items():
        frames = np.array(list(frames)); g = F[rec]['walkers/walker_0']; dt = float(F[rec].attrs['dt']); j = g['joints'][:].T; p = g['position'][:].T.astype(float); q = quat(g['quaternion'][:].T)
        k = float(np.ravel(g['scaling/subtree_0'].attrs['size_factor'])[0]); K = mine / (k * (np.linalg.norm(rp[ix['lfemur']] - rp[ix['ltibia']]) + np.linalg.norm(rp[ix['ltibia']] - rp[ix['lfoot']])))
        def feet(t): d.qpos[:] = j[t]; mujoco.mj_kinematics(m, d); X = quat(d.xquat[1:]); return X
        go = np.array([np.cos(np.radians(aim)), np.sin(np.radians(aim)), 0]); M = Ro.from_matrix(np.stack([np.cross([0, 0, 1.], go), [0, 0, 1.], go]))
        G = {b: [] for b in MAP}
        for t in frames:
            X = feet(t); now = lambda c: M * q[t] * X[ix[c]] * rest[ix[c]].inv()
            for b, c in MAP.items(): G[b].append((now(c) if b != 'spine' else Ro.concatenate([now('lowerback'), now(c)]).mean()) * C[b])
        S = {}
        for b in MAP:
            Q = Ro.concatenate(G[b]).as_quat()
            for i in range(1, len(Q)): Q[i] *= np.sign(Q[i] @ Q[i - 1])
            S[b] = Ro.from_quat(gaussian_filter1d(Q, .9, axis=0, mode='nearest'))
        pos = gaussian_filter1d(M.apply(p[frames]) * K, .9, axis=0, mode='nearest'); n = len(frames)
        loc = {b: (S[bones[parent[i]]].inv() * S[b] if parent[i] >= 0 else S[b]) for i, b in enumerate(bones)}
        for s in 'LR': e = J['hand' + s] - J['fore' + s]; loc['fore' + s] = Ro.concatenate([turn(e, v) for v in loc['fore' + s].apply(e)])
        at = {}; r = {}
        for i, b in enumerate(bones): P = parent[i]; r[b] = loc[b] if P < 0 else r[bones[P]] * loc[b]; at[b] = pos if P < 0 else at[bones[P]] + r[bones[P]].apply(J[b] - J[bones[P]])
        sole = {s: np.minimum(at['foot' + s][:, 1] + r['foot' + s].apply([0, -J['footL'][1], -.05])[:, 1], at['foot' + s][:, 1] + r['foot' + s].apply([0, -J['footL'][1], .11])[:, 1]) for s in 'LR'}
        up = np.arange(n) if name not in ('fall', 'rise', 'fore') else np.flatnonzero(pos[:, 1] > .75 * mine)
        floor = np.percentile(np.minimum(sole['L'], sole['R'])[up], 12); pos[:, 1] -= floor
        for s in 'LR': sole[s] = sole[s] - floor
        e_ = -1 if name == 'rise' else 0; mid = (at['footL'][e_] + at['footR'][e_]) / 2; pos[:, 0] -= mid[0]; pos[:, 2] -= mid[2]
        ball = {s: at['foot' + s] + r['foot' + s].apply([0, -J['footL'][1], .11]) for s in 'LR'}; v = {s: np.linalg.norm(np.gradient(ball[s][:, [0, 2]], axis=0), axis=1) / dt for s in 'LR'}
        on = [((sole[s] < .05) & (v[s] < .55)) for s in 'LR']; keep = np.arange(0, n, nth); print(f'{name:6} {rec} {n * dt:.2f}s keep {len(keep)}  hips {pos[:, 1].min() / mine:.2f}-{pos[:, 1].max() / mine:.2f}  travel {np.ptp(pos[:, 0]):.2f} {np.ptp(pos[:, 2]):.2f}  feet L z {np.round(at["footL"][[0, n // 2, -1], 2] - mid[2], 2)} R z {np.round(at["footR"][[0, n // 2, -1], 2] - mid[2], 2)} chest yaw {np.round(S["chest"].as_euler("YXZ", True)[::max(1, n // 8), 0])}')
        info[name] = dict(at=at0, n=len(keep), dt=round(dt * nth, 3), on=[''.join('1' if o[i] else '0' for i in keep) for o in on]); at0 += len(keep)
        D = np.concatenate([np.stack([loc[b].as_quat() for b in bones], 1).reshape(n, -1), pos / mine], 1)[keep]; D[:, :-3] = np.where(np.repeat(D[:, 3:-3:4] < 0, 4, 1), -D[:, :-3], D[:, :-3]); data.append(D)
    raw = np.round(np.concatenate(data) * 16000).astype('<i2').tobytes()
    open(out, 'w').write('// Made by tools/moves.py from recordings of real people (Carnegie Mellon University motion capture database).\n// Per clip: at the first pose, n how many, dt seconds between them, on when each foot is planted. A pose is a turn for each bone, and the hips in leg lengths.\nexport default ' + json.dumps(dict(bones=len(bones), clips=info), separators=(',', ':'))[:-1] + ',data:\'' + base64.b64encode(raw).decode() + '\'};\n')
if __name__ == '__main__': main(*sys.argv[1:5])
