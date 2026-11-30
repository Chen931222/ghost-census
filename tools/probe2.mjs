const API='https://api.gbif.org/v1/occurrence/search';
const q=(lat,lon,years,extra={})=>{const u=new URL(API);Object.entries({geo_distance:`${lat},${lon},5km`,year:years,hasCoordinate:'true',hasGeospatialIssue:'false',occurrenceStatus:'PRESENT',limit:'0',...extra}).forEach(([k,v])=>Array.isArray(v)?v.forEach(x=>u.searchParams.append(k,x)):u.searchParams.set(k,v));return fetch(u).then(r=>r.json())};
const owl=2497921; // Aegolius funereus? check
for (const [n,lat,lon] of [['cp',40.7829,-73.9654],['tc',24.1477,120.6736]]) {
  const all=await q(lat,lon,'1900,2005',{facet:'BASIS_OF_RECORD'});
  console.log(n,'old by basis',all.facets[0].counts.map(c=>c.name+':'+c.count).join(' '));
  const rec=await q(lat,lon,'2016,2026',{facet:'BASIS_OF_RECORD'});
  console.log(n,'recent by basis',rec.facets[0].counts.map(c=>c.name+':'+c.count).join(' '));
}
const s=await fetch('https://api.gbif.org/v1/species/match?name=Aegolius%20funereus').then(r=>r.json());
const b=await q(40.7829,-73.9654,'1900,2005',{taxonKey:String(s.usageKey),facet:'BASIS_OF_RECORD'});
console.log('boreal owl CP basis', b.facets[0].counts.map(c=>c.name+':'+c.count).join(' '));
const inst=await q(40.7829,-73.9654,'1900,2005',{taxonKey:String(s.usageKey),facet:'INSTITUTION_CODE'});
console.log('institution', inst.facets[0].counts.map(c=>c.name+':'+c.count).join(' '));
