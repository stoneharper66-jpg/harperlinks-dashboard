import numpy as np, soundfile as sf
from scipy.signal import butter, sosfilt
SR=48000; rng=np.random.default_rng(404); O='/home/user/harperlinks-promo/public/sfx3/'
tt=lambda d: np.arange(int(d*SR))/SR
lp=lambda x,f: sosfilt(butter(2,f,'low',fs=SR,output='sos'),x)
hp=lambda x,f: sosfilt(butter(2,f,'high',fs=SR,output='sos'),x)
bp=lambda x,a,b: sosfilt(butter(2,[a,b],'band',fs=SR,output='sos'),x)
def rev(x,dec=0.6,mix=0.15,seed=9):
    n=int(dec*SR); ir=np.random.default_rng(seed).standard_normal(n)*np.exp(-tt(dec)*6.9/dec); ir=lp(ir,6500); ir/=np.sqrt((ir**2).sum())
    w=np.convolve(x,ir); return np.concatenate([x,np.zeros(len(w)-len(x))])*(1-mix)+w*mix*2
def save(n,x,pk):
    x=x/np.abs(x).max()*pk; f=int(0.003*SR); x[-f:]*=np.linspace(1,0,f); x[:2]*=0; sf.write(O+n+'.wav',x.astype(np.float32),SR)
# p-morph: soft air swish whose peak sits at 0.20s (place 6 frames before the landing)
for i,(c0,c1) in enumerate([(500,2600),(650,3200),(420,2200),(560,2900)]):
    d=0.34; t=tt(d); n=rng.standard_normal(len(t)); y=np.zeros_like(n)
    env=np.where(t<0.2,(t/0.2)**2,np.exp(-(t-0.2)*22))
    for s in range(0,len(n),256):
        p=s/len(n); c=c0+(c1-c0)*min(1,p/0.6); y[s:s+256]=bp(n[max(0,s-2048):s+256],c*0.5,min(16000,c*1.4))[-len(n[s:s+256]):]
    tone=np.sin(2*np.pi*np.cumsum(300+500*np.minimum(1,t/0.2))/SR)*env*0.12
    save(f'p-morph{i}',rev(y*env+tone,0.5,0.14,seed=i),0.42)
# p-sub: very soft low landing thump
t=tt(0.25); y=np.sin(2*np.pi*np.cumsum(70+50*np.exp(-t*40))/SR)*np.exp(-t*16)*np.minimum(1,t/0.003)
save('p-sub',y,0.5)
# p-pop0-3: rounded glassy pops, rising notes
for i,f in enumerate([880,988,1109,1319]):
    t=tt(0.18); fr=f*(1+0.25*np.exp(-t*60)); y=np.sin(2*np.pi*np.cumsum(fr)/SR)*np.exp(-t*30)*np.minimum(1,t/0.002)+0.25*np.sin(2*np.pi*2*f*t)*np.exp(-t*45)
    save(f'p-pop{i}',rev(y,0.4,0.12,seed=20+i),0.36)
# p-tick0-5: crisp soft UI ticks, rising for counters
for i,f in enumerate([1600,1700,1800,1910,2020,2140]):
    t=tt(0.06); y=np.sin(2*np.pi*f*t)*np.exp(-t*110)+0.35*bp(rng.standard_normal(len(t)),3000,8000)*np.exp(-t*260)
    save(f'p-tick{i}',rev(y,0.25,0.08,seed=30+i),0.3)
# p-done: two-note soft chime
y=np.zeros(int(0.9*SR))
for o,f in ((0,1318.5),(0.07,1975.5)):
    t=tt(0.8); z=(np.sin(2*np.pi*f*t)+0.15*np.sin(2*np.pi*2*f*t))*np.exp(-t*7)*np.minimum(1,t/0.003); i0=int(o*SR); y[i0:i0+len(z)]+=z[:len(y)-i0]
save('p-done',rev(y,0.8,0.2,seed=41),0.34)
# p-msg / p-msg2: message bloops (in / out)
for n,(a,b) in {'p-msg':(660,990),'p-msg2':(990,660)}.items():
    t=tt(0.16); fr=a*(b/a)**np.minimum(1,t/0.06); y=np.sin(2*np.pi*np.cumsum(fr)/SR)*np.exp(-t*24)*np.minimum(1,t/0.003)
    save(n,rev(y,0.4,0.14,seed=50),0.34)
# p-type: three tiny typing taps
y=np.zeros(int(0.32*SR))
for o in (0,0.09,0.2):
    t=tt(0.04); z=bp(rng.standard_normal(len(t)),2500,6500)*np.exp(-t*180); i0=int(o*SR); y[i0:i0+len(z)]+=z
save('p-type',y,0.22)
# p-whoosh: wider reveal whoosh, peak at 0.25s
d=0.6; t=tt(d); n=rng.standard_normal(len(t)); y=np.zeros_like(n); env=np.where(t<0.25,(t/0.25)**2,np.exp(-(t-0.25)*9))
for s in range(0,len(n),256):
    p=s/len(n); c=300+5000*np.sin(np.pi*min(1,p*1.4))**2; y[s:s+256]=bp(n[max(0,s-2048):s+256],max(60,c*0.4),min(16000,c*1.4))[-len(n[s:s+256]):]
save('p-whoosh',rev(y*env,0.7,0.18,seed=60),0.5)
# p-click: crisp mouse click
t=tt(0.05); y=bp(rng.standard_normal(len(t)),1800,7000)*np.exp(-t*300)+0.6*np.sin(2*np.pi*2400*t)*np.exp(-t*200)
save('p-click',y,0.5)
# p-success: gentle three-note rise
y=np.zeros(int(1.4*SR))
for o,f in ((0,1046.5),(0.08,1318.5),(0.16,1568)):
    t=tt(1.2); z=(np.sin(2*np.pi*f*t)+0.2*np.sin(2*np.pi*2*f*t))*np.exp(-t*4.5)*np.minimum(1,t/0.004); i0=int(o*SR); y[i0:i0+len(z)]+=z[:len(y)-i0]
save('p-success',rev(y,1.2,0.25,seed=70),0.36)
# p-blip: tiny wink blip
t=tt(0.09); y=np.sin(2*np.pi*np.cumsum(1200+900*np.minimum(1,t/0.04))/SR)*np.exp(-t*40)
save('p-blip',y,0.25)
print('ok')
