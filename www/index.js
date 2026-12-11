/**@import {Chart, Legend} from "chart.js" */

const DashCharts = {
    CPUmem:null,
    TPS:null,
    MSPT:null
}


/**@type {Chart} */
DashCharts.CPUmem = new Chart(document.getElementById("dash-CPU-MEM-Usage"),{
    type: "line",
    data:{
        labels: ["19:10","19:11","19:12"],
        datasets: [
            {
                label:"CPU",
                data: [100,50,70],
                borderColor: '#4bc0c0',
                backgroundColor: '#4bc0c033'
            },
            {
                label:"Memory",
                data: [100,70,20],
                borderColor: '#d6ce57',
                backgroundColor: '#abc04b33'
            }
        ]
    },
    options: {
        scales: {
            y: {
                min: 0,
                max: 100
            }
        },
        responsive: true,
        plugins: {
            legend: {
                display: false
            }
        }
    }
})
/**@type {Chart} */
DashCharts.TPS = new Chart(document.getElementById("dash-TPS"),{
    type:"line",
    plugins: {
        Legend: {
            display:false
        }
    },
    options: {
        scales: {
            y: {min:0,max:20}
        },
        responsive: true,
        plugins: {
            legend: {
                display: false
            }
        }
    },
    data: {
        labels: ["19:10","19:11","19:12"],
        datasets:[
            {
                label: "TPS",
                data: [20,19.6,19.8],
                borderColor: 'rgb(68, 153, 56)',
                backgroundColor: 'rgba(124, 233, 109, 0.25)'
            }
        ]
    }
})
/**@type {Chart} */
DashCharts.MSPT = new Chart(document.getElementById("dash-MSPT"),{
    type: "line",
    options: {
        responsive:true,
        scales: {
            y: {
                suggestedMin: 40,
                suggestedMax: 60
            }
        },
        plugins: {
            legend: {
                display: false
            }
        }
    },
    data: {
        labels: ["19:10","19:11","19:12"],
        datasets: [
            {
                label: "MSPT",
                data: [50,49.8,49.6],
                borderColor: 'rgb(94, 167, 201)',
                backgroundColor: 'rgba(94, 167, 201, 0.25)'
            }
        ]
    }
})


// Console


// Change
const BtnType = ["dashboard","console","player","backup","blockevents","jobs","user","debug","settings"]
BtnType.forEach((v)=>{
    document.querySelector(`[data-type='${v}']`).addEventListener("click",(ev)=>{
        for (const b of BtnType) {
            if (b === v) continue;
            document.getElementById(b).style.display = "none";
        }
        const ele = document.getElementById(v);
        const nowPage = document.getElementById("topBar").querySelector(".right .nowPage")
        // 洗濯したメニューを表示させる
        ele.style.display = "flex"
        // メニューに合わせてタイトルと上のバーの部分を変更
        nowPage.querySelector("img").src = ev.currentTarget.querySelector('img').src;
        nowPage.querySelector("h1").textContent = v.charAt(0).toUpperCase() + v.slice(1);
    })
})