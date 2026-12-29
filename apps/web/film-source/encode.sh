# Turns the rendered frames into what the page loads. Run beside film/.
set -e; cd ~/paydrill-render; F=$(v/bin/python -c 'import imageio_ffmpeg as f;print(f.get_ffmpeg_exe())'); rm -rf web; mkdir -p web/dive
C="-hide_banner -loglevel error -y"; T="-color_primaries bt709 -color_trc bt709 -colorspace bt709 -color_range tv"
V="scale=out_color_matrix=bt709:out_range=tv"
one(){ l=$1 n=$2 film=$3 fx=$4
 $F $C -framerate 60 -i film/$l-$film-%03d.png -vf "$fx$V,format=yuv420p10le" $T -c:v libsvtav1 -preset 4 -crf 30 -g 600 -threads 6 web/$l-$n.webm
 $F $C -framerate 60 -i film/$l-$film-%03d.png -vf "$fx$V,format=yuv420p" $T -c:v libx264 -preset slow -crf 21 -tune film -threads 6 -movflags +faststart web/$l-$n.mp4; }
for l in wide tall; do one $l arrive arrive ""; one $l repair repair ""; one $l undo repair "reverse,"; done
v/bin/python - <<'P'
from PIL import Image; from pathlib import Path; from concurrent.futures import ThreadPoolExecutor as T
def go(job):
    a,b,size,q=job; im=Image.open(a).convert('RGB')
    if size: im=im.resize(size,Image.LANCZOS)
    im.save(b,quality=q,method=6)
jobs=[]
for l,size,step in(('wide',(1600,1000),1),('tall',(780,1560),2)):
    for s in('naive','careful'):
        jobs.append((f'film/{l}-still-{s}-000.png',f'web/{l}-{s}.webp',None,84))
        fr=list(range(0,90,step)); fr[-1]=89
        jobs+= [(f'film/{l}-dive-{s}-{i:03d}.png',f'web/dive/{l}-{s}-{k:03d}.webp',size,74) for k,i in enumerate(fr)]
    jobs.append((f'film/{l}-arrive-000.png',f'web/{l}-opening.webp',None,80))
list(T(8).map(go,jobs))
P
du -sh web; ls -la web
