import torch, torchaudio as ta
from chatterbox.tts import ChatterboxTTS
m=ChatterboxTTS.from_pretrained(device="cpu")
L=["It starts with a missed call.","A message, left unread.","A lead that goes cold.","But what if nothing slipped through?",
"Introducing HarperLinks.","Your AI front office.","Riley answers every call.","Harper books the jobs.","Flynn chases every lead.",
"Sage keeps you posting.","Indi runs your website.","And Darcy keeps score.","Six AI employees. One team.","Working day and night.",
"So you can get back to the work you love.","The first ten get half off, for life.","Join the waitlist today."]
calm=[(5,0.5,0.5),(17,0.55,0.5),(29,0.5,0.45)]
up=[(5,0.6,0.48),(17,0.65,0.45),(29,0.6,0.5),(41,0.62,0.47)]
for i,txt in enumerate(L):
  cf=calm if i<4 else up[:4 if i in (4,7,8,15) else 3]
  for k,(seed,ex,cfg) in enumerate(cf):
    torch.manual_seed(seed); w=m.generate(txt,audio_prompt_path="cbx-out/ref_female.wav",exaggeration=ex,cfg_weight=cfg)
    ta.save(f"cbx-out/film_{i}_{k}.wav",w,m.sr); print(i,k,flush=True)
