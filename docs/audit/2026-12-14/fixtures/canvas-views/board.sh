#!/bin/sh
# Switch the canvas view to the board $1
A=$(dirname "$0")
$A/c eval "const s=document.querySelector('.canvasview__head select'); const set=Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set; set.call(s,'$1'); s.dispatchEvent(new Event('change',{bubbles:true})); s.value"
