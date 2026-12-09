const express =require('express');
const app = express();

app.get('/',(req,res)=>{
    res.send('splitease Api working');
});

app.listen(5000,()=>{
    console.log('server is running on port 5000');
});