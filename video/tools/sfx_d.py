import numpy as np, soundfile as sf
from scipy.signal import butter, sosfilt
SR=48000; rng=np.random.default_rng(77); O='/home/user/harperlinks-promo/public/sfx3/'
tt=lambda d: np.arange(int(d*SR))/SR
lp=lambda x,f: sosfilt(butter(2,f,'low',fs=SR,output='sos'),x)
hp=lambda x,f: sosfilt(butter(2,f,'high',fs=SR,output='sos'),x)
bp=lambda x,a,b: sosfilt(butter(2,[a,b],'band',fs=SR,output='sos'),x)
def rev(x,dec=0.9,mix=0.18,seed=3):
    n=int(dec*SR); ir=np.random.default_rng(seed).standard_normal(n)*np.exp(-tt(dec)*6.9/dec); ir=lp(ir,7000); ir/=np.sqrt((ir**2).sum())
    w=np.convolve(x,ir); return np.concatenate([x,np.zeros(len(w)-len(x))])*(1-mix)+w*mix*2
def save(name,x,peak=0.7):
    x=x/np.abs(x).max()*peak; f=int(0.004*SR); x[-f:]*=np.linspace(1,0,f); sf.write(O+name+'.wav',x.astype(np.float32),SR)
def sweep(d,c0,c1,shape):
    t=tt(d); n=rng.standard_normal(len(t)); y=np.zeros_like(n)
    for s in range(0,len(n),512):
        p=s/len(n); c=c0+(c1-c0)*shape(p); y[s:s+512]=bp(n[max(0,s-2048):s+512],max(40,c*0.45),min(20000,c*1.5))[-len(n[s:s+512]):]
    return t,y
# cinematic impact: sub drop + body + air
t=tt(3.0); f=30+70*np.exp(-t*9)
y=np.sin(2*np.pi*np.cumsum(f)/SR)*np.exp(-t*1.3)*1.0+0.5*lp(rng.standard_normal(len(t)),900)*np.exp(-t*7)+0.15*hp(rng.standard_normal(len(t)),3000)*np.exp(-t*18)
save('f-impact',rev(y,2.2,0.25),0.8)
# softer cut hit
t=tt(1.2); f=45+90*np.exp(-t*14); y=np.sin(2*np.pi*np.cumsum(f)/SR)*np.exp(-t*4)+0.3*lp(rng.standard_normal(len(t)),1500)*np.exp(-t*20)
save('f-hit',rev(y,0.9,0.18),0.7)
# riser (2s) ending at the end of the file
t,y=sweep(2.0,300,9000,lambda p:p**2); y=y*(t/2.0)**2.2
ton=sum(np.sin(2*np.pi*np.cumsum(220*k*(1+t/2.0))/SR) for k in (1,1.5,2))*(t/2.0)**3*0.15
save('f-riser',y+ton,0.5)
# morph whooms (filtered air, pitch glide), 4 variants
for i,(a,b,d) in enumerate([(200,3500,0.55),(300,4500,0.5),(180,3000,0.6),(260,5000,0.45)]):
    t,y=sweep(d,a,b,lambda p:np.sin(np.pi*p)); env=np.sin(np.pi*t/d)**2
    tone=np.sin(2*np.pi*np.cumsum(120+260*(t/d))/SR)*env*0.25
    save(f'f-morph{i}',rev(y*env+tone,0.7,0.2,seed=i+5),0.55)
# phone buzz (vibrate x2)
y=np.zeros(int(0.9*SR))
for o in (0,0.42):
    t=tt(0.3); z=np.sign(np.sin(2*np.pi*170*t))*0.5+np.sin(2*np.pi*170*t); z=lp(z,900)*np.minimum(1,t/0.01)*np.minimum(1,(0.3-t)/0.02)
    i0=int(o*SR); y[i0:i0+len(z)]+=z
save('f-buzz',rev(y,0.4,0.1),0.5)
# heartbeat thump pair
y=np.zeros(int(0.9*SR))
for o,g in ((0,1),(0.22,0.7)):
    t=tt(0.3); z=np.sin(2*np.pi*np.cumsum(55+40*np.exp(-t*30))/SR)*np.exp(-t*14)*g; i0=int(o*SR); y[i0:i0+len(z)]+=z
save('f-heart',y,0.7)
# dark drone bed (8s) for the cold open
t=tt(8.0); y=sum(np.sin(2*np.pi*f*t+rng.uniform(0,6))*(0.6+0.4*np.sin(2*np.pi*t*r)) for f,r in ((55,0.07),(82.4,0.11),(110,0.05),(164.8,0.13)))
y=lp(y+0.1*lp(rng.standard_normal(len(t)),300),900)*np.minimum(1,t/1.5)*np.minimum(1,(8-t)/1.5)
save('f-drone',rev(y,2.5,0.3),0.4)
# message pop (soft glassy two-note) and cold descending tone
t=tt(0.35); y=np.sin(2*np.pi*988*t)*np.exp(-t*14)+np.sin(2*np.pi*1480*np.maximum(0,t-0.06))*np.exp(-np.maximum(0,t-0.06)*14)*(t>0.06)
save('f-msg',rev(y,0.6,0.2),0.45)
t=tt(1.0); y=np.sin(2*np.pi*np.cumsum(660*(0.5**(t/1.0)))/SR)*np.exp(-t*2.5)*np.minimum(1,t/0.01)
save('f-cold',rev(lp(y,3000),1.0,0.3),0.45)
# reverse swell into a hit (1.2s)
t=tt(1.2); y=hp(rng.standard_normal(len(t)),2500)*(t/1.2)**4+sum(np.sin(2*np.pi*f*t) for f in (440,660,880))*(t/1.2)**5*0.2
save('f-reverse',rev(y,0.3,0.1),0.45)
# bright logo shine (bell cluster)
t=tt(2.5); y=sum(np.sin(2*np.pi*f*t)*np.exp(-t*(2+k)) for k,f in enumerate((1046.5,1318.5,1568,2093,2637)))*np.minimum(1,t/0.003)
save('f-shine',rev(y,1.8,0.35),0.4)
# clock ticks
t=tt(0.06); y=bp(rng.standard_normal(len(t)),2500,7000)*np.exp(-t*120)+np.sin(2*np.pi*1900*t)*np.exp(-t*90)*0.5
save('f-tick',y,0.35)
# light pluck set for UI elements, 6 notes of a pentatonic
for i,n in enumerate([72,74,76,79,81,84]):
    f=440*2**((n-69)/12); t=tt(0.6); y=(np.sin(2*np.pi*f*t)+0.3*np.sin(2*np.pi*2*f*t)+0.1*np.sin(2*np.pi*3*f*t))*np.exp(-t*7)*np.minimum(1,t/0.003)
    save(f'f-pluck{i}',rev(y,0.8,0.22),0.4)
print('ok')
