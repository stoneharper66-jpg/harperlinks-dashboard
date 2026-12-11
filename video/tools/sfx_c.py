import numpy as np, soundfile as sf
from scipy.signal import butter, sosfilt
SR=48000; rng=np.random.default_rng(21); O='/home/user/harperlinks-promo/public/sfx3/'
tt=lambda d: np.arange(int(d*SR))/SR
lp=lambda x,f: sosfilt(butter(2,f,'low',fs=SR,output='sos'),x)
hp=lambda x,f: sosfilt(butter(2,f,'high',fs=SR,output='sos'),x)
bp=lambda x,a,b: sosfilt(butter(2,[a,b],'band',fs=SR,output='sos'),x)
def rev(x,dec=0.9,mix=0.18):
    n=int(dec*SR); ir=np.random.default_rng(3).standard_normal(n)*np.exp(-tt(dec)*6.9/dec); ir=lp(ir,7000); ir/=np.sqrt((ir**2).sum())
    w=np.convolve(x,ir); return np.concatenate([x,np.zeros(len(w)-len(x))])*(1-mix)+w*mix*2
def save(name,x,peak=0.7):
    x=x/np.abs(x).max()*peak; f=int(0.004*SR); x[-f:]*=np.linspace(1,0,f); sf.write(O+name+'.wav',x.astype(np.float32),SR)
# notification dings (two-tone, original)
for i,(a,b) in enumerate([(1318,1760),(1175,1568),(1397,1865),(1245,1661)]):
    y=np.zeros(int(0.5*SR))
    for o,f in ((0,a),(0.07,b)):
        t=tt(0.4); z=(np.sin(2*np.pi*f*t)+0.2*np.sin(2*np.pi*f*2*t))*np.exp(-t*12)*np.minimum(1,t/0.002); i0=int(o*SR); y[i0:i0+len(z)]+=z[:len(y)-i0]
    save(f'a-ding{i}',rev(y,0.5,0.12),0.5)
# wooden knocks
for i,f in enumerate([520,640,760,880]):
    t=tt(0.14); y=np.sin(2*np.pi*f*t)*np.exp(-t*45)+0.5*bp(rng.standard_normal(len(t)),1500,5000)*np.exp(-t*160)
    save(f'a-knock{i}',rev(y,0.4,0.1),0.55)
# paper slide
t=tt(0.32); n=rng.standard_normal(len(t)); y=np.zeros_like(n)
for s in range(0,len(n),512):
    c=6000-4500*(s/len(n)); y[s:s+512]=bp(n[max(0,s-2048):s+512],c*0.5,min(20000,c*1.3))[-len(n[s:s+512]):]
save('a-slide',y*np.sin(np.pi*t/0.32)**1.5,0.45)
# big wipe whoosh
t=tt(0.9); n=rng.standard_normal(len(t)); y=np.zeros_like(n)
for s in range(0,len(n),512):
    p=s/len(n); c=250+6000*np.sin(np.pi*p)**2; y[s:s+512]=bp(n[max(0,s-2048):s+512],max(60,c*0.4),min(20000,c*1.5))[-len(n[s:s+512]):]
save('a-wipe',rev(y*np.sin(np.pi*t/0.9)**2,0.8,0.15),0.6)
# calm resolve chord
t=tt(2.2); y=sum(np.sin(2*np.pi*440*2**((n-69)/12)*t)*np.exp(-t*1.6) for n in [60,64,67,71,76])*np.minimum(1,t/0.02)
save('a-calm',rev(lp(y,5000),1.6,0.3),0.5)
# deep boom
t=tt(2.0); f=36+60*np.exp(-t*7); y=np.sin(2*np.pi*np.cumsum(f)/SR)*np.exp(-t*1.8)+0.4*lp(rng.standard_normal(len(t)),400)*np.exp(-t*6)
save('a-boom',y,0.75)
# light-line zips
for i,(f0,f1) in enumerate([(700,2400),(900,2800),(600,2000)]):
    t=tt(0.28); fr=f0*(f1/f0)**(t/0.28); y=np.sin(2*np.pi*np.cumsum(fr)/SR)*np.exp(-t*9)*np.minimum(1,t/0.004)*0.6+0.25*hp(rng.standard_normal(len(t)),6000)*np.exp(-t*30)
    save(f'a-zip{i}',rev(y,0.6,0.18),0.4)
# rising shimmer swell
t=tt(1.6); y=np.zeros_like(t)
for k in range(14):
    f=1800*2**(k/7); y+=np.sin(2*np.pi*f*t+rng.uniform(0,6))*(t/1.6)**(1+k*0.15)
y=y*np.minimum(1,(1.6-t)/0.08)
save('a-swell',rev(y,1.2,0.3),0.35)
print('ok')
