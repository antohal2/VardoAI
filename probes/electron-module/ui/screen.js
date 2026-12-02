document.querySelector('#invoke').addEventListener('click',async()=>{
 document.querySelector('#result').textContent=JSON.stringify(await window.vardo.invoke({text:document.querySelector('#text').value}));
});
