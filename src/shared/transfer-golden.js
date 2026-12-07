/* 自动生成：由 tools/build-transfer.mjs 生成，与 artifacts/golden/roster.handoff-midway.json 同源，请勿手改 */
(function () {
  'use strict';
  const BKT = globalThis.BKT || (globalThis.BKT = {});
  BKT.GOLDEN_ROSTER = {
  "artifactId": "roster-transfer-chess-midnight-oznjky",
  "scenarioId": "transfer-chess-midnight",
  "generatedAt": 21.2,
  "delivered": true,
  "deliveredAt": 12,
  "sealed": true,
  "timetable": {
    "lastFerryAt": 18,
    "branchDepartAt": 6,
    "passengerLeadTime": 2,
    "horizon": 24
  },
  "windows": [
    {
      "shipId": "early",
      "start": 1,
      "end": 4,
      "source": "pin",
      "pinned": true,
      "earlyUnload": true
    },
    {
      "shipId": "late",
      "start": 9,
      "end": 15,
      "source": "pin",
      "pinned": true,
      "earlyUnload": false
    }
  ],
  "emptyBridgeGaps": [
    {
      "from": 4,
      "to": 9,
      "duration": 5,
      "afterShip": "early",
      "beforeShip": "late"
    }
  ],
  "cargo": [
    {
      "shipId": "early",
      "readyAt": 4,
      "branchDepartAt": 6,
      "status": "caught",
      "earlyUnload": true
    }
  ],
  "passengers": [
    {
      "passengerId": "p-e-1",
      "name": "林渡",
      "shipId": "early",
      "ticket": "through",
      "destinationId": "island-north",
      "destinationName": "北岛",
      "via": "last",
      "windowStart": 1,
      "windowEnd": 4,
      "status": "caught",
      "reason": "ok-last",
      "reasonText": "赶上末班接驳船",
      "connectionAt": 18,
      "deadline": 16
    },
    {
      "passengerId": "p-e-2",
      "name": "沈湾",
      "shipId": "early",
      "ticket": "through",
      "destinationId": "island-south",
      "destinationName": "南岛",
      "via": "branch",
      "windowStart": 1,
      "windowEnd": 4,
      "status": "caught",
      "reason": "ok-branch",
      "reasonText": "赶上支线回航",
      "connectionAt": 6,
      "deadline": 4
    },
    {
      "passengerId": "p-e-3",
      "name": "何渡",
      "shipId": "early",
      "ticket": "regular",
      "destinationId": "harbor-west",
      "destinationName": "西港",
      "via": "last",
      "windowStart": 1,
      "windowEnd": 4,
      "status": "regular",
      "reason": "ordinary-ticket",
      "reasonText": "普通票旅客，不参与联票接驳核算",
      "connectionAt": null,
      "deadline": null
    },
    {
      "passengerId": "p-l-1",
      "name": "顾潮",
      "shipId": "late",
      "ticket": "through",
      "destinationId": "island-north",
      "destinationName": "北岛",
      "via": "last",
      "windowStart": 9,
      "windowEnd": 15,
      "status": "caught",
      "reason": "ok-last",
      "reasonText": "赶上末班接驳船",
      "connectionAt": 18,
      "deadline": 16
    },
    {
      "passengerId": "p-l-2",
      "name": "苏屿",
      "shipId": "late",
      "ticket": "through",
      "destinationId": "island-north",
      "destinationName": "北岛",
      "via": "last",
      "windowStart": 9,
      "windowEnd": 15,
      "status": "caught",
      "reason": "ok-last",
      "reasonText": "赶上末班接驳船",
      "connectionAt": 18,
      "deadline": 16
    },
    {
      "passengerId": "p-l-3",
      "name": "陆汀",
      "shipId": "late",
      "ticket": "through",
      "destinationId": "island-south",
      "destinationName": "南岛",
      "via": "branch",
      "windowStart": 9,
      "windowEnd": 15,
      "status": "missed",
      "reason": "missed-branch-before-arrival",
      "reasonText": "错过支线：本船到港前支线已回航",
      "connectionAt": 6,
      "deadline": 4
    }
  ],
  "buoys": [
    {
      "id": "buoy-1",
      "shipId": "early",
      "shipName": "早到船 · 晨鸥号",
      "at": 1,
      "kind": "seen",
      "note": "交接前一班船员所见：晨鸥号靠桥并启动提前卸货",
      "sourceCommandId": "tcmd-hand-buoy-1",
      "recordedAt": 1.2
    },
    {
      "id": "buoy-2",
      "shipId": "early",
      "shipName": "早到船 · 晨鸥号",
      "at": 3.9,
      "kind": "heard",
      "note": "交接前一班船员所闻：货盘落地声与支线检票铃",
      "sourceCommandId": "tcmd-hand-buoy-2",
      "recordedAt": 2
    },
    {
      "id": "buoy-3",
      "shipId": "late",
      "shipName": "晚到船 · 夜鹭号",
      "at": 9.1,
      "kind": "heard",
      "note": "夜鹭号靠桥汽笛，晚船旅客开始下船",
      "sourceCommandId": "tcmd-hand-buoy-3",
      "recordedAt": 9.2
    },
    {
      "id": "buoy-4",
      "shipId": "late",
      "shipName": "晚到船 · 夜鹭号",
      "at": 13,
      "kind": "seen",
      "note": "交付后复核所见：接驳桥已留空，末班旅客沿通道走向码头",
      "sourceCommandId": "tcmd-hand-buoy-4",
      "recordedAt": 13.2
    }
  ],
  "lateNotice": {
    "accepted": true,
    "acceptedAt": 19.2,
    "payload": {
      "noticeId": "notice-last-ferry-gone",
      "arrivedAt": 19.2,
      "note": "《末班已走》材料在末班 18:00 离港后延迟送达，仅一次"
    },
    "rejections": []
  },
  "summary": {
    "total": 6,
    "through": 5,
    "regular": 1,
    "caught": 4,
    "missed": 1,
    "caughtLast": 3,
    "missedLast": 0,
    "caughtBranch": 1,
    "missedBranch": 1,
    "cargoCaughtBranch": 1
  },
  "computedBy": "BKT.buildRoster"
};
})();
