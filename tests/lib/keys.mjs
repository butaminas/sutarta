// One key of each format services publish, as a template ({{hex:40}} becomes 40 hex digits: notes.mjs), so no whole key
// stands in the repo. Lengths and characters as in the rules of gitleaks and trufflehog.
export const KEYS = [
  'ghp_{{alnum:36}}', 'ghs_{{alnum:36}}', 'github_pat_{{alnum:22}}_{{alnum:59}}', 'glpat-{{base64url:20}}', 'AKIA{{upper:16}}', 'AIza{{base64url:35}}', 'xoxb-{{digits:12}}-{{digits:13}}-{{alnum:24}}',
  'sk-ant-api03-{{base64url:93}}AA', 'sk-proj-{{base64url:156}}', 'sk-{{alnum:48}}', 'sk-or-v1-{{hex:64}}', 'sk_live_{{alnum:24}}', 'rk_test_{{alnum:99}}', 'sk_prod_{{alnum:24}}', 'eyJ{{alnum:33}}.eyJ{{base64url:80}}.{{base64url:43}}', 'base64:{{base64:43}}=',
  'hooks.slack.com/services/T{{upper:10}}/B{{upper:10}}/{{alnum:24}}', 'discord.com/api/webhooks/{{digits:18}}/{{base64url:68}}',
  'npm_{{alnum:36}}', 'pypi-AgEIcHlwaS5vcmc{{base64url:150}}', 'pypi-AgENdGVzdC5weXBpLm9yZw{{base64url:150}}', 'rubygems_{{hex:48}}', 'dckr_pat_{{base64url:27}}', 'dckr_oat_{{base64url:32}}', 'CLOJARS_{{lower:60}}', 'pnu_{{alnum:36}}',
  'glrt-{{base64url:20}}', 'gldt-{{base64url:20}}', 'glft-{{base64url:20}}', 'glsoat-{{base64url:20}}', 'glffct-{{base64url:20}}', 'glrt-t1_{{base64url:27}}.{{lower:9}}', 'glcbt-64_{{base64url:20}}', 'glptt-{{hex:40}}', 'glimt-{{base64url:25}}', 'glagent-{{base64url:50}}', 'gloas-{{base64url:64}}',
  'CCIPAT_{{alnum:22}}_{{hex:40}}', 'sgp_{{hex:40}}', 'sgp_{{hex:16}}_{{hex:40}}', 'AKCp{{alnum:69}}',
  'hvs.{{alnum:24}}', 'hvs.{{base64url:95}}', 'hvb.{{base64url:140}}', 'dop_v1_{{hex:64}}', 'doo_v1_{{hex:64}}', 'dor_v1_{{hex:64}}', 'HRKU-AA{{base64url:58}}', 'fm1r_{{base64:120}}', 'fm2_{{base64:120}}', 'fo1_{{base64url:43}}',
  'pscale_tkn_{{alnum:43}}', 'pscale_pw_{{alnum:43}}', 'pscale_oauth_{{alnum:43}}', 'sbp_{{hex:40}}', 'pul-{{hex:40}}', 'tskey-auth-{{alnum:12}}-{{alnum:32}}', 'tskey-api-{{alnum:12}}-{{alnum:32}}', 'dapi{{hex:32}}', 'dapi{{hex:32}}-2', 'dp.pt.{{alnum:43}}', 'dp.st.dev_eu.{{alnum:43}}',
  '{{alnum:14}}.atlasv1.{{base64url:67}}', 'ops_eyJ{{base64:300}}', 'AGE-SECRET-KEY-1{{age:58}}', 'sha256~{{base64url:43}}', 'ABSK{{base64:120}}',
  'glsa_{{alnum:32}}_{{hex:8}}', 'glc_eyJ{{base64:80}}', 'sntryu_{{hex:64}}', 'sntrys_eyJ{{base64:100}}_{{base64:43}}', 'NRAK-{{upper:27}}', 'NRJS-{{hex:19}}', 'NRII-{{base64url:32}}', 'phx_{{alnum:43}}',
  'SG.{{base64url:22}}.{{base64url:43}}', 're_{{base58:8}}_{{base58:24}}', 'xkeysib-{{hex:64}}-{{alnum:16}}', 'xapp-1-A{{upper:10}}-{{digits:13}}-{{hex:64}}', 'xoxe-1-{{upper:146}}', 'xoxe.xoxp-1-{{upper:163}}',
  '{{digits:10}}:AA{{base64url:33}}', 'M{{alnum:23}}.{{alnum:6}}.{{base64url:27}}', 'SK{{hex:32}}', 'shpat_{{hex:32}}', 'shpca_{{hex:32}}', 'shppa_{{hex:32}}', 'shpss_{{hex:32}}', 'shippo_live_{{hex:40}}', 'whsec_{{base64:32}}',
  'sq0atp-{{base64url:22}}', 'sq0csp-{{base64url:43}}', 'EAAA{{base64url:60}}', 'EZAK{{alnum:54}}', 'EZTK{{alnum:54}}', 'FLWSECK-{{lower:32}}-X', 'FLWSECK_TEST-{{hex:32}}-X', 'duffel_live_{{base64url:43}}', 'EAAM{{alnum:150}}',
  'lin_api_{{alnum:40}}', 'lin_oauth_{{hex:64}}', 'ntn_{{digits:11}}{{alnum:35}}', 'figd_{{base64url:40}}', 'figoh_{{base64url:40}}', 'pat{{alnum:14}}.{{hex:64}}', 'pat-na1-{{uuid}}', 'pat-eu1-{{uuid}}', 'ATATT3{{base64url:186}}', 'PMAK-{{hex:24}}-{{hex:34}}', 'rdme_{{lower:70}}',
  'GOCSPX-{{base64url:28}}', '{{alnum:3}}8Q~{{base64url:34}}', 'tfp_{{alnum:59}}',
  'hf_{{alnum:34}}', 'api_org_{{alnum:34}}', 'gsk_{{alnum:52}}', 'r8_{{alnum:37}}', 'xai-{{alnum:80}}', 'pplx-{{alnum:48}}',
];
