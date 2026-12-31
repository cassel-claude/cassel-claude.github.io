"""Turns recorded human walking and running into js/gait.js.

The recordings are from the Carnegie Mellon University motion capture database (mocap.cs.cmu.edu), in the version
Google DeepMind fitted to a jointed figure for dm_control:
  https://storage.googleapis.com/dm_control/cmu_2020_dfe3e9e0.h5   and   humanoid_CMU_V2020.xml from the dm_control package.

  pip install mujoco h5py numpy scipy
  python tools/gait.py cmu_2020_dfe3e9e0.h5 humanoid_CMU_V2020.xml rig.json js/gait.js

rig.json holds the game's skeleton: { bones, parent, J: { pilot: [[x, y, z], ...] } }, copied from the header of tex/folk.js.
The pilot is the one to fit: his arms rest at his sides, where others fold theirs or hold a spear.
"""
import base64, json, sys
import h5py, mujoco, numpy as np
from scipy.ndimage import gaussian_filter1d
from scipy.spatial.transform import Rotation as Ro, RotationSpline

# recording, first frame, frames in one full cycle (two steps), how far to even out left and right, how much to lengthen the stride
# (the last is the fastest run with its reach drawn out: nothing in the library sprints on a clock that can be trusted)
CLIPS = [('CMU_008_04', 66, 44, .4, 1), ('CMU_035_02', 34, 38, .4, 1), ('CMU_016_21', 24, 31, .5, 1), ('CMU_016_35', 0, 27, .7, 1), ('CMU_009_09', 8, 25, .7, 1), ('CMU_016_46', 10, 23, .8, 1), ('CMU_016_46', 10, 23, 1., 1.24)]
N = 32
MAP = dict(root='root', spine='upperback', chest='thorax', neck='upperneck', head='head', clavL='lclavicle', clavR='rclavicle', armL='lhumerus', armR='rhumerus', foreL='lradius', foreR='rradius', handL='lwrist', handR='rwrist', thighL='lfemur', thighR='rfemur', calfL='ltibia', calfR='rtibia', footL='lfoot', footR='rfoot')
SEG = dict(armL=('foreL', 'lradius'), armR=('foreR', 'rradius'), foreL=('handL', 'lwrist'), foreR=('handR', 'rwrist'), thighL=('calfL', 'ltibia'), thighR=('calfR', 'rtibia'), calfL=('footL', 'lfoot'), calfR=('footR', 'rfoot'))
quat = lambda q: Ro.from_quat(q, scalar_first=True)

def turn(a, b):  # the smallest turn that carries direction a to b
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b); c = np.cross(a, b); s = np.linalg.norm(c)
    return Ro.from_rotvec(c / (s + 1e-12) * np.arctan2(s, a @ b))

def main(h5, xml, rigfile, out):
    F = h5py.File(h5, 'r'); m = mujoco.MjModel.from_xml_path(xml); d = mujoco.MjData(m); mujoco.mj_kinematics(m, d)
    ix = {m.body(i).name: i - 1 for i in range(1, m.nbody)}; rest = quat(d.xquat[1:].copy()); rp = d.xpos[1:].copy()
    rig = json.load(open(rigfile)); bones = rig['bones'][:19]; parent = rig['parent']; J = {b: np.array(rig['J']['pilot'][i]) for i, b in enumerate(rig['bones'])}
    C = {b: Ro.identity() for b in MAP}
    for b, (kid, ck) in SEG.items(): C[b] = turn(J[kid] - J[b], rp[ix[ck]] - rp[ix[MAP[b]]])
    for s in 'LR': C['hand' + s] = C['fore' + s]
    leg = lambda j, a, b, c: np.linalg.norm(j[a] - j[b]) + np.linalg.norm(j[b] - j[c])
    mine = leg(J, 'thighL', 'calfL', 'footL'); flip = lambda q: Ro.from_quat(q.as_quat() * [1, -1, -1, 1]); other = lambda b: b[:-1] + 'R' if b[-1] == 'L' else b[:-1] + 'L' if b[-1] == 'R' and b != 'R' else b
    clips, data = [], []
    for name, a, L, even, more in CLIPS:
        g = F[name]['walkers/walker_0']; dt = float(F[name].attrs['dt']); j = g['joints'][:].T; p = g['position'][:].T.astype(float); q = quat(g['quaternion'][:].T); T = len(j); k = float(np.ravel(g['scaling/subtree_0'].attrs['size_factor'])[0]); theirs = k * (np.linalg.norm(rp[ix['lfemur']] - rp[ix['ltibia']]) + np.linalg.norm(rp[ix['ltibia']] - rp[ix['lfoot']])); K = mine / theirs
        step = p[a + L] - p[a]; go = np.array([step[0], step[1], 0]); far = np.linalg.norm(go); go /= far; M = Ro.from_matrix(np.stack([np.cross([0, 0, 1.], go), [0, 0, 1.], go]))  # world to: x left, y up, z ahead
        G = {b: [] for b in MAP}
        for t in range(T):
            d.qpos[:] = j[t]; mujoco.mj_kinematics(m, d); X = quat(d.xquat[1:]); now = lambda c: M * q[t] * X[ix[c]] * rest[ix[c]].inv()
            for b, c in MAP.items(): G[b].append((now(c) if b != 'spine' else Ro.concatenate([now('lowerback'), now(c)]).mean()) * C[b])
        ph = np.arange(N) / N; tt = a + ph * L; f = np.arange(T); S = {}
        for b in MAP:
            r = Ro.concatenate(G[b]); sp = RotationSpline(f, r); e = -(r[a].inv() * r[a + L]).as_rotvec(); S[b] = sp(tt) * Ro.from_rotvec((ph - .5)[:, None] * e)  # close the loop by spreading the difference over it
        pos = M.apply(p) * K; pos = np.stack([np.interp(tt, f, pos[:, i]) for i in range(3)], 1); end = M.apply(p[a + L]) * K - M.apply(p[a]) * K; pos -= ph[:, None] * end; pos -= pos.mean(0) * [1, 0, 1]
        half = lambda x: np.roll(x, -N // 2, 0)
        def mix(u, v, w): return u * Ro.from_rotvec(w * (u.inv() * v).as_rotvec())
        S = {b: mix(S[b], flip(Ro.from_quat(half(S[other(b)].as_quat()))), even / 2) for b in MAP}; pos = pos * (1 - even / 2) + half(pos) * [-1, 1, 1] * even / 2
        yaw = Ro.from_euler('y', -S['root'].as_euler('YXZ')[:, 0].mean()); S = {b: yaw * S[b] for b in S}
        for b in S: # take the tremor out of 33 frames a second
            Q = S[b].as_quat(); 
            for i in range(1, N): Q[i] *= np.sign(Q[i] @ Q[i - 1])
            if Q[-1] @ Q[0] < 0: raise SystemExit(f'{name} {b} turns right round')
            S[b] = Ro.from_quat(gaussian_filter1d(Q, .8, axis=0, mode='wrap'))
        pos = gaussian_filter1d(pos, .8, axis=0, mode='wrap')
        if more > 1:
            for b in S:
                if b[:-1] in ('thigh', 'calf', 'arm', 'fore', 'foot'): c = S[b].mean(); S[b] = c * Ro.from_rotvec((c.inv() * S[b]).as_rotvec() * (more if b[:-1] != 'foot' else 1.1))
            for b, x in (('spine', 4), ('chest', 7), ('neck', 5)): S[b] = Ro.from_euler('x', x, True) * S[b]
            far *= more; dt /= 1.3
        loc = {b: (S[bones[parent[i]]].inv() * S[b] if parent[i] >= 0 else S[b]) for i, b in enumerate(bones)}
        for s in 'LR': # an elbow only folds: drop the twist that fitting one skeleton to another leaves along the forearm
            e = J['hand' + s] - J['fore' + s]; loc['fore' + s] = Ro.concatenate([turn(e, v) for v in loc['fore' + s].apply(e)])
        def feet(): # ankle and sole of each foot, walking on the spot, on the game's own legs
            W = {}; at = {}; r = {}
            for i, b in enumerate(bones): P = parent[i]; r[b] = loc[b] if P < 0 else r[bones[P]] * loc[b]; at[b] = (pos if P < 0 else at[bones[P]] + r[bones[P]].apply(J[b] - J[bones[P]]))
            for s in 'LR': W[s] = (at['foot' + s], np.minimum(at['foot' + s][:, 1] + r['foot' + s].apply([0, -J['footL'][1], -.05])[:, 1], at['foot' + s][:, 1] + r['foot' + s].apply([0, -J['footL'][1], .12])[:, 1]), r['foot' + s])
            return W
        W = feet(); lead = int((W['L'][0][:, 2]).argmax()); roll = lambda x: np.roll(x, -lead, 0); pos = roll(pos); loc = {b: Ro.from_quat(roll(loc[b].as_quat())) for b in loc}; W = feet()
        floor = np.sort(np.minimum(W['L'][1], W['R'][1]))[:N // 3].mean(); pos[:, 1] -= floor; W = feet(); stride = far * K; hold = []
        for s in 'LR': # on the ground while the sole is low and keeps pace with it
            back = -np.gradient(np.concatenate([W[s][0][-2:, 2], W[s][0][:, 2], W[s][0][:2, 2]]))[2:-2] * N / stride; low = W[s][1] - W[s][1].min(); on = (low < .04) & (back > .4); hold.append(on if on.any() else low < .03)
        on = [[int(i) for i in range(N) if h[i] and not h[i - 1]] + [int(i) for i in range(N) if not h[i] and h[i - 1]] for h in hold]
        knee = [(loc['calfL'][i]).as_rotvec()[0] * 57.3 for i in range(0, N, 4)]; slide = [np.ptp((W[s][0][:, 2] + np.arange(N) / N * stride)[h]) if on[i][0] < on[i][1] else -1 for i, (s, h) in enumerate(zip('LR', hold))]
        print(f'{name} {far / L / dt:.2f} m/s  per leg {far / L / dt / theirs:.2f}  stride per leg {stride / mine:.2f}  contact {on}  slide {np.round(slide, 3)}  width {abs((W["L"][0] - W["R"][0])[:, 0].mean()):.2f}  hip {pos[:, 1].min() / mine:.3f}-{pos[:, 1].max() / mine:.3f}  knee {np.round(knee)}')
        clips.append(dict(v=round(far / L / dt / theirs, 3), s=round(stride / mine, 3), on=on)); data.append(np.concatenate([np.stack([loc[b].as_quat() for b in bones], 1).reshape(N, -1), pos / mine], 1))
    D = np.concatenate(data); D[:, :-3] = np.where(np.repeat(D[:, 3:-3:4] < 0, 4, 1), -D[:, :-3], D[:, :-3]); raw = np.round(D * 16000).astype('<i2').tobytes()
    open(out, 'w').write('// Made by tools/gait.py from recordings of people walking and running (Carnegie Mellon University motion capture database).\n// Per clip: v speed and s length of one full cycle, both in leg lengths; on: when each foot is down. Then 32 poses: a turn for each bone, and the hips.\nexport default ' + json.dumps(dict(n=N, bones=len(bones), clips=clips), separators=(',', ':'))[:-1] + ',data:\'' + base64.b64encode(raw).decode() + '\'};\n')

if __name__ == '__main__': main(*sys.argv[1:5])
