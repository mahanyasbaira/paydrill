# Turns the rendered frames into what the page loads. Run beside film/ with bash.
set -e; cd ~/paydrill-render; F=$(v/bin/python -c 'import imageio_ffmpeg as f;print(f.get_ffmpeg_exe())'); rm -rf web; mkdir -p web/dive
# The home folder is a network disk, too slow to encode from.
L=$(mktemp -d /tmp/paydrill.XXXXXX); trap 'rm -rf "$L"' EXIT; mkdir $L/film
ls film/*.png film/*.json | xargs -P 24 -n 20 cp -t $L/film; mkdir -p $L/web/dive; H=$PWD; cd $L; echo copied
C="-nostdin -hide_banner -loglevel error -y"; T="-color_primaries bt709 -color_trc bt709 -colorspace bt709 -color_range tv"
V="scale=out_color_matrix=bt709:out_range=tv"
one(){ l=$1 n=$2 film=$3 fx=$4
 $F $C -framerate 60 -i film/$l-$film-%03d.png -vf "$fx$V,format=yuv420p10le" $T -c:v libsvtav1 -preset 5 -crf 30 -g 600 -svtav1-params lp=4 web/$l-$n.webm
 $F $C -framerate 60 -i film/$l-$film-%03d.png -vf "$fx$V,format=yuv420p" $T -c:v libx264 -preset slow -crf 21 -tune film -threads 4 -movflags +faststart web/$l-$n.mp4; }
pids=()
for l in wide tall; do for j in "arrive arrive" "repair repair" "undo repair reverse,"; do one $l $j & pids+=($!); done; done
for s in naive careful; do one wide heist-$s heist-$s & pids+=($!); done
for p in "${pids[@]}"; do wait $p; done; echo clips done
$H/v/bin/python - <<'P'
import json, shutil
from PIL import Image; from concurrent.futures import ThreadPoolExecutor as T
def go(job):
    a,b,size,q=job; im=Image.open(a).convert('RGB')
    if size: im=im.resize(size,Image.LANCZOS)
    im.save(b,quality=q,method=6)
jobs=[]
for l,size,step in(('wide',(1600,1000),1),('tall',(780,1560),2)):
    shutil.copy(f'film/wells-{l}.json','web')
    for s in('naive','careful'):
        jobs.append((f'film/{l}-still-{s}-000.png',f'web/{l}-{s}.webp',None,84))
        fr=list(range(0,90,step)); fr[-1]=89
        jobs+= [(f'film/{l}-dive-{s}-{i:03d}.png',f'web/dive/{l}-{s}-{k:03d}.webp',size,74) for k,i in enumerate(fr)]
    jobs.append((f'film/{l}-arrive-000.png',f'web/{l}-opening.webp',None,80))
for name,frame in(('before','naive-040'),('naive','naive-234'),('careful','careful-174')):
    jobs.append((f'film/wide-heist-{frame}.png',f'web/wide-heist-{name}.webp',None,84))
list(T(8).map(go,jobs))
# A close look at one of each kind of well, for the key.
im=Image.open('film/wide-still-naive-000.png').convert('RGB'); W,H=im.size; wells=json.load(open('film/wells-wide.json'))
for kind,name in(('coin','w-address'),('empty','issuer-payment'),('fake','lookalike-token'),('extra','large-id')):
    x,y,w,h=wells[name]; cx,cy=(x+w/2)*W/100,(y+h/2)*H/100; cw=w*W/100*1.3; ch=cw*312/400
    im.crop([round(v) for v in(cx-cw/2,cy-ch/2,cx+cw/2,cy+ch/2)]).resize((400,312),Image.LANCZOS).save(f'web/well-{kind}.webp',quality=86,method=6)
P
cp -r web/. $H/web/; echo finished; du -sh web
