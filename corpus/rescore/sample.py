import json,random,collections
m=json.load(open('/home/user/w/harness-maturity-analysis/corpus/manifest.json'))
es=[e for e in m['entries'] if not e.get('scanStatus')]
by=collections.defaultdict(list)
for e in es: by[e['category']].append(e['name'])
random.seed(298)
pick=[]
for c,v in sorted(by.items()):
    k=min(len(v),max(3,round(len(v)*0.05)))
    pick+=random.sample(v,k)
print(len(pick),file=__import__('sys').stderr)
open('sample.txt','w').write('\n'.join(pick)+'\n')
open('all.txt','w').write('\n'.join(e['name'] for e in es)+'\n')
