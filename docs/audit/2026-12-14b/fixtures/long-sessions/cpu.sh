#!/bin/sh
# CPU seconds used so far by this session's main and renderer processes. Reads only.
r=$(pgrep -f -- "type=renderer.*long-sessions/session/user-data" | head -1); m=$(ps -o ppid= -p $r | tr -d ' ')
ps -o time= -p $m,$r | awk -F: '{s=0; for(i=1;i<=NF;i++) s=s*60+$i; printf "%.2f ", s} END {print ""}'
