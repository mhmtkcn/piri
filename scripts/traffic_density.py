#!/usr/bin/env python3
"""Import authorized, already historical aggregate traffic observations; no tracking identifiers."""
import argparse,csv,datetime as dt,json,math,pathlib
ROOT=pathlib.Path(__file__).resolve().parents[1];OUT=ROOT/'data'
def aggregate(rows):
    totals={}
    for row in rows:
        try:lon,lat,count=map(float,(row['longitude'],row['latitude'],row['count']))
        except (ValueError,KeyError,TypeError):continue
        if not all(map(math.isfinite,(lon,lat,count))) or not -180<=lon<180 or not -90<=lat<90 or count<0:continue
        cell=(math.floor(lon),math.floor(lat));totals[cell]=totals.get(cell,0)+count
    return totals
def main():
    a=argparse.ArgumentParser();a.add_argument('kind',choices=['air','ship']);a.add_argument('csv');a.add_argument('--period',required=True);a.add_argument('--end-date',required=True);a.add_argument('--authorized-use',action='store_true');args=a.parse_args()
    if not args.authorized_use:a.error('Confirm data license, attribution and redistribution rights')
    end=dt.date.fromisoformat(args.end_date)
    if (dt.datetime.now(dt.timezone.utc).date()-end).days<2:a.error('Use historical data at least two calendar days old')
    with open(args.csv,encoding='utf-8-sig',newline='') as f:totals=aggregate(csv.DictReader(f))
    if not totals:raise ValueError('Empty traffic data')
    maxcount=max(totals.values());fs=[]
    for (lon,lat),count in totals.items():
        if count<=0:continue
        fs.append({'type':'Feature','geometry':{'type':'Point','coordinates':[lon+.5,lat+.5]},'properties':{'name':'Historical '+args.kind+' traffic','category':args.kind,'intensity':math.log1p(count)/math.log1p(maxcount),'observed_at':end.isoformat()+'T00:00:00Z'}})
    if not fs:raise ValueError('Empty positive traffic data')
    OUT.mkdir(exist_ok=True);p=OUT/('world-'+args.kind+'.json');tmp=p.with_suffix('.tmp')
    tmp.write_text(json.dumps({'period':args.period,'generated_at':dt.datetime.now(dt.timezone.utc).isoformat(),'data':{'type':'FeatureCollection','features':fs}},separators=(',',':')));tmp.replace(p)
if __name__=='__main__':main()
