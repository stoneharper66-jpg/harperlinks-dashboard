import json,re,numpy as np,soundfile as sf,librosa
from faster_whisper import WhisperModel
from scipy.signal import butter,sosfilt
SR=24000; D="/home/user/harperlinks-promo/public/vo"
m=WhisperModel("small.en",device="cpu",compute_type="int8")
L={'film':["It starts with a missed call.","A message, left unread.","A lead that goes cold.","But what if nothing slipped through?",
"Introducing HarperLinks.","Your AI front office.","Riley answers every call.","Harper books the jobs.","Flynn chases every lead.",
"Sage keeps you posting.","Indi runs your website.","And Darcy keeps score.","Six AI employees. One team.","Working day and night.",
"So you can get back to the work you love.","The first ten get half off, for life.","Join the waitlist today."]}
MIN={'film':[2.8,2.6,2.6,2.9,2.6,2.6,2.4,2.4,2.4,2.4,2.4,2.5,2.5,2.5,2.9,3.0]}
import glob, sys
FORCE={8:[sys.argv[1]]} if len(sys.argv)>1 else {}
norm=lambda s: re.sub(r'[^a-z0-9]','',s.lower().replace('six','6').replace('indie','indi').replace('indy','indi').replace('flin','flynn').replace('harperlinks','harperlinks').replace('harper links','harperlinks').replace('10','ten').replace('flynnn','flynn'))
def load(fn): a,_=sf.read(fn); return a.mean(1) if a.ndim>1 else a
def trim(a):
    env=np.convolve(np.abs(a),np.ones(480)/480,'same'); on=np.where(env>env.max()*0.07)[0]
    x=a[max(0,on[0]-int(0.04*SR)):min(len(a),on[-1]+int(0.17*SR))].copy(); fi=int(0.01*SR); fo=int(0.07*SR); x[:fi]*=np.linspace(0,1,fi); x[-fo:]*=np.linspace(1,0,fo)**2; return x
def capgaps(x,maxs=0.3):
    env=np.convolve(np.abs(x),np.ones(480)/480,'same'); q=env<env.max()*0.035; out=[]; i=0; n=len(x)
    while i<n:
        j=i
        while j<n and q[j]==q[i]: j+=1
        seg=x[i:j]
        if q[i] and i>0 and j<n and (j-i)>maxs*SR:
            h=int(maxs*SR/2); seg=np.concatenate([seg[:h]*np.linspace(1,0,h),seg[-h:]*np.linspace(0,1,h)])
        out.append(seg); i=j
    return np.concatenate(out)
def polish(x):
    f=lambda x,c,t: sosfilt(butter(2,c,t,fs=SR,output='sos'),x)
    x=f(x,85,'high'); x=x+0.18*f(x,[2500,5500],'band')-0.12*f(x,[6500,9500],'band')
    env=np.convolve(np.abs(x),np.ones(240)/240,'same'); thr=np.percentile(env,80); g=np.where(env>thr,(thr/np.maximum(env,1e-9))**0.4,1.0)
    x=x*np.convolve(g,np.ones(120)/120,'same'); v=x[np.abs(x)>np.percentile(np.abs(x),60)]; return x*10**((-20-20*np.log10(np.sqrt((v**2).mean())))/20)
for key,lines in L.items():
    segs=[]
    for i,txt in enumerate(lines):
        best=None
        files=FORCE.get(i) or sorted(glob.glob(f'cbx-out/{key}_{i}_*.wav'))
        for fn in files:
            k=fn; a16,_=librosa.load(fn,sr=16000); s,_=m.transcribe(a16,word_timestamps=True); ws=[w for x in s for w in x.words]
            heard=''.join(w.word for w in ws).strip(); ok=norm(heard)==norm(txt)
            gaps=max([ws[j+1].start-ws[j].end for j in range(len(ws)-1)] or [0])
            f0,_,_=librosa.pyin(a16,fmin=90,fmax=450,sr=16000); mv=float(np.nanstd(f0)) if np.isfinite(np.nanstd(f0)) else 0.0
            print(key,i,k,ok,round(gaps,2),round(mv),'|',heard)
            if ok and gaps<0.9:
                sc=gaps*30-mv
                if best is None or sc<best[1]: best=(fn,sc)
        if best is None: print('!! no clean take for',key,i,txt); best=(f'cbx-out/{key}_{i}_0.wav',0)
        segs.append((txt,polish(capgaps(trim(load(best[0]))))))
    d=lambda j: len(segs[j][1])/SR
    st=[1.0]
    for j in range(1,len(segs)): st.append(st[-1]+max(d(j-1)+0.4,MIN[key][j-1]))
    tot=st[-1]+d(len(segs)-1); out=np.zeros(int(tot*SR)+10); ch=[]
    for t,(txt,x) in zip(st,segs):
        out[int(t*SR):int(t*SR)+len(x)]+=x; ch.append({"text":txt,"start":round(t,3),"dur":round(len(x)/SR,3),"onsets":[0]})
    out=out/np.abs(out).max()*0.89; sf.write(f"{D}/{key}-full.wav",out.astype(np.float32),SR)
    VV=json.load(open(f"{D}/vo2.json")); VV[key]={"file":f"{key}-full.wav","total":round(tot,3),"chunks":ch}; json.dump(VV,open(f"{D}/vo2.json","w"),indent=1)
    a,_=librosa.load(f"{D}/{key}-full.wav",sr=16000); s,_=m.transcribe(a); print(key,round(tot,2),[c['start'] for c in ch],"CHECK:",' '.join(t.text.strip() for t in s))
