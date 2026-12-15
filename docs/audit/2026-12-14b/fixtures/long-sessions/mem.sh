#!/bin/sh
# RSS in MB of this session's Stone: main, renderer, GPU. Reads only. The main pid is the parent of the renderer.
r=$(pgrep -f -- "type=renderer.*long-sessions/session/user-data" | head -1)
m=$(ps -o ppid= -p $r | tr -d ' ')
printf "main=%d " $(( $(ps -o rss= -p $m) / 1024 ))
for pid in $(ps -axo pid,ppid | awk -v m=$m '$2==m {print $1}'); do
  t=$(ps -o command= -p $pid | grep -o -- '--type=[a-z-]*' | head -1)
  printf "%s=%d " "${t#--type=}" $(( $(ps -o rss= -p $pid) / 1024 ))
done; echo
