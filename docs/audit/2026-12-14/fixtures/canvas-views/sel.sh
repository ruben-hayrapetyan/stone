#!/bin/sh
# Set the Nth (0-based) select inside $1 (a CSS selector) to value $3.
A=$(dirname "$0")
$A/c eval "const s=document.querySelectorAll('$1')[$2]; const set=Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set; set.call(s,'$3'); s.dispatchEvent(new Event('change',{bubbles:true})); s.value"
