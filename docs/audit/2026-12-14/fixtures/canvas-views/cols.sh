#!/bin/sh
A=$(dirname "$0")
$A/c eval 'JSON.stringify([...document.querySelectorAll(".board__column")].map(c=>c.querySelector(".board__head .eyebrow").textContent+": "+[...c.querySelectorAll(".board__card b")].map(b=>b.textContent).join(",")))'
