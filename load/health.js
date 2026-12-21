import http from 'k6/http';
import {check,sleep} from 'k6';
export const options={vus:2,duration:'5s',thresholds:{checks:['rate==1'],http_req_failed:['rate==0']}};
export default function(){
  const response=http.get((__ENV.BASE_URL||'http://127.0.0.1:3000')+'/api/v1/health-check');
  check(response,{'health ok':r=>r.status===200 && r.json('message')==='OK'});
  sleep(0.25);
}
