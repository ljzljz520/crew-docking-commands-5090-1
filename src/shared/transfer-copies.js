/* 自动生成：由 tools/build-transfer.mjs 从 inputs/transfer/*.json 生成，请勿手改 */
(function () {
  'use strict';
  const BKT = globalThis.BKT || (globalThis.BKT = {});
  BKT.INPUT_COPIES = [
  {
    "id": "transfer-copy.default-strand",
    "title": "转船输入副本：默认局面——早船占住唯一桥位，晚船联票旅客接不上末班",
    "scenarioId": "transfer-chess-midnight",
    "description": "船员不做任何调度干预的基准局面：早到船晨鸥号按计划 [1,10) 长占唯一靠桥位，晚到船夜鹭号只能 [10,17) 靠桥，空桥要到 17:00 才出现，晚船末班联票旅客走到接驳码头的截止时刻是 16:00，全部错过末班；早船南岛支线旅客也因 10:00 才下船而错过支线回航（6:00）。副本只含舷边浮标证据，用于与固定窗口、提前卸货两份副本对照后果。",
    "tags": [
      "transfer",
      "baseline",
      "missed-last",
      "bridge-occupied"
    ],
    "commands": [
      {
        "at": 0.5,
        "command": {
          "id": "tcmd-default-buoy-1",
          "type": "buoy-sighting",
          "shipId": "early",
          "at": 1.1,
          "kind": "seen",
          "note": "晨鸥号按计划靠上唯一桥位，舷边看见吃水线压桥"
        }
      },
      {
        "at": 9.6,
        "command": {
          "id": "tcmd-default-buoy-2",
          "type": "buoy-sighting",
          "shipId": "late",
          "at": 9.2,
          "kind": "heard",
          "note": "夜鹭号在港外鸣笛等待，桥位仍被晨鸥号占用"
        }
      }
    ]
  },
  {
    "id": "transfer-copy.early-unload",
    "title": "转船输入副本：早船提前卸货，接驳桥提前留空并赶上支线回航",
    "scenarioId": "transfer-chess-midnight",
    "description": "晨鸥号带货且有南岛支线联票旅客沈湾：默认 [1,10) 窗口下货物与旅客都赶不上 6:00 支线回航。船员安排提前卸货，靠桥 3 分钟即卸完，有效窗口缩为 [1,4)，货物 4:00 就绪、沈湾 4:00 下船，6:00 前完成接驳，货物与旅客均赶上支线。同时浮标记录卸货瞬间的所见所闻。",
    "tags": [
      "transfer",
      "early-unload",
      "branch-return",
      "cargo"
    ],
    "commands": [
      {
        "at": 0.6,
        "command": {
          "id": "tcmd-unload-declare",
          "type": "early-unload",
          "shipId": "early"
        }
      },
      {
        "at": 3.2,
        "command": {
          "id": "tcmd-unload-buoy-seen",
          "type": "buoy-sighting",
          "shipId": "early",
          "at": 3.8,
          "kind": "seen",
          "note": "舷边看见最后一只货盘落地，接驳桥开始留空"
        }
      },
      {
        "at": 4.4,
        "command": {
          "id": "tcmd-unload-buoy-heard",
          "type": "buoy-sighting",
          "shipId": "early",
          "at": 4.2,
          "kind": "heard",
          "note": "听见支线检票铃响，沈湾一家已在接驳通道上"
        }
      }
    ]
  },
  {
    "id": "transfer-copy.handoff-midway",
    "title": "转船输入副本：一次交付中途的交接包——可断点续演并核对动作不双算",
    "scenarioId": "transfer-chess-midnight",
    "description": "供船员从一次交付中途继续的交接输入：前半段固定晨鸥号窗口并提前卸货、记录浮标，中段改签夜鹭号顾潮的联票终点为北岛（仍走末班）、固定夜鹭号窗口并交付《联票旅客的下船名册》；交付后仍追加一条浮标证据，再由验收者送入一次《末班已走》延迟材料。全部指令带稳定 command id：快照断点续演、打乱重排或重复送入时，已生效动作绝不被算两次，最终名册与 artifacts/golden 金样逐字段一致。",
    "tags": [
      "transfer",
      "handoff",
      "snapshot",
      "idempotent",
      "golden"
    ],
    "commands": [
      {
        "at": 0.3,
        "command": {
          "id": "tcmd-hand-pin-early",
          "type": "pin-window",
          "shipId": "early",
          "start": 1,
          "end": 9
        }
      },
      {
        "at": 0.7,
        "command": {
          "id": "tcmd-hand-unload",
          "type": "early-unload",
          "shipId": "early"
        }
      },
      {
        "at": 1.2,
        "command": {
          "id": "tcmd-hand-buoy-1",
          "type": "buoy-sighting",
          "shipId": "early",
          "at": 1,
          "kind": "seen",
          "note": "交接前一班船员所见：晨鸥号靠桥并启动提前卸货"
        }
      },
      {
        "at": 2,
        "command": {
          "id": "tcmd-hand-buoy-2",
          "type": "buoy-sighting",
          "shipId": "early",
          "at": 3.9,
          "kind": "heard",
          "note": "交接前一班船员所闻：货盘落地声与支线检票铃"
        }
      },
      {
        "at": 4.5,
        "command": {
          "id": "tcmd-hand-change",
          "type": "change-destination",
          "passengerId": "p-l-1",
          "destinationId": "island-north",
          "reason": "顾潮临时改往北岛会合，仍持末班联票"
        }
      },
      {
        "at": 6,
        "command": {
          "id": "tcmd-hand-pin-late",
          "type": "pin-window",
          "shipId": "late",
          "start": 9,
          "end": 15
        }
      },
      {
        "at": 9.2,
        "command": {
          "id": "tcmd-hand-buoy-3",
          "type": "buoy-sighting",
          "shipId": "late",
          "at": 9.1,
          "kind": "heard",
          "note": "夜鹭号靠桥汽笛，晚船旅客开始下船"
        }
      },
      {
        "at": 12,
        "command": {
          "id": "tcmd-hand-deliver",
          "type": "deliver-roster",
          "reason": "交接节点：交付联票旅客的下船名册成品"
        }
      },
      {
        "at": 13.2,
        "command": {
          "id": "tcmd-hand-buoy-4",
          "type": "buoy-sighting",
          "shipId": "late",
          "at": 13,
          "kind": "seen",
          "note": "交付后复核所见：接驳桥已留空，末班旅客沿通道走向码头"
        }
      },
      {
        "at": 19.2,
        "command": {
          "id": "tcmd-hand-late",
          "type": "accept-late-material",
          "noticeId": "notice-last-ferry-gone",
          "arrivedAt": 19.2,
          "note": "《末班已走》材料在末班 18:00 离港后延迟送达，仅一次"
        }
      }
    ]
  },
  {
    "id": "transfer-copy.late-material",
    "title": "转船输入副本：《末班已走》材料在名册交付之后延迟送达一次",
    "scenarioId": "transfer-chess-midnight",
    "description": "验收者专用局面：船员先按固定窗口方案完成调度并交付下船名册；交付后窗口、联票终点、卸货安排全部封板，仅舷边浮标仍可追加。验收者随后把《末班已走》材料送入（只允许一次），系统回看各份作品的可修改余地：第二次送入必须被拒收并留下拒绝记录。",
    "tags": [
      "transfer",
      "acceptance",
      "late-material",
      "amendability"
    ],
    "commands": [
      {
        "at": 0.5,
        "command": {
          "id": "tcmd-late-pin-early",
          "type": "pin-window",
          "shipId": "early",
          "start": 1,
          "end": 8
        }
      },
      {
        "at": 9.3,
        "command": {
          "id": "tcmd-late-pin-late",
          "type": "pin-window",
          "shipId": "late",
          "start": 9,
          "end": 15
        }
      },
      {
        "at": 9.7,
        "command": {
          "id": "tcmd-late-buoy",
          "type": "buoy-sighting",
          "shipId": "late",
          "at": 9.4,
          "kind": "seen",
          "note": "夜鹭号按固定窗口靠桥，末班旅客列队下船"
        }
      },
      {
        "at": 11,
        "command": {
          "id": "tcmd-late-deliver",
          "type": "deliver-roster",
          "reason": "验收前置：交付下船名册"
        }
      },
      {
        "at": 13.5,
        "command": {
          "id": "tcmd-late-notice-1",
          "type": "accept-late-material",
          "noticeId": "notice-last-ferry-gone",
          "arrivedAt": 19,
          "note": "《末班已走》延迟送达：末班接驳船 18:00 离港"
        }
      },
      {
        "at": 14.2,
        "command": {
          "id": "tcmd-late-notice-2",
          "type": "accept-late-material",
          "noticeId": "notice-last-ferry-gone-duplicate",
          "arrivedAt": 20,
          "note": "重复补送，应被拒收"
        }
      },
      {
        "at": 15,
        "command": {
          "id": "tcmd-late-buoy-post",
          "type": "buoy-sighting",
          "shipId": "early",
          "at": 14.8,
          "kind": "heard",
          "note": "交付后复核仍可记录：听见港调广播末班离港钟声"
        }
      }
    ]
  },
  {
    "id": "transfer-copy.window-fix",
    "title": "转船输入副本：船员在窗口固定两船靠岸窗口，留空接驳桥接上末班客",
    "scenarioId": "transfer-chess-midnight",
    "description": "船员直接在协作舱固定一班船的靠岸窗口：晨鸥号到港即固定为 [1,7)，夜鹭号到港（9:00）后固定为 [9,15)，两窗不冲突并留出自 7:00 的两趟空桥；晚船末班联票旅客 15:00 下船、17:00 前走到接驳码头，赶上 18:00 末班。舷边浮标保存固定窗口时实际看到与听到的一刻。",
    "tags": [
      "transfer",
      "pin-window",
      "empty-bridge",
      "catch-last"
    ],
    "commands": [
      {
        "at": 0.4,
        "command": {
          "id": "tcmd-fix-pin-early",
          "type": "pin-window",
          "shipId": "early",
          "start": 1,
          "end": 7
        }
      },
      {
        "at": 9.3,
        "command": {
          "id": "tcmd-fix-pin-late",
          "type": "pin-window",
          "shipId": "late",
          "start": 9,
          "end": 15
        }
      },
      {
        "at": 1.4,
        "command": {
          "id": "tcmd-fix-buoy-seen",
          "type": "buoy-sighting",
          "shipId": "early",
          "at": 1,
          "kind": "seen",
          "note": "窗口固定后晨鸥号准点靠桥，舷边看见首根缆绳挂桩"
        }
      },
      {
        "at": 9.6,
        "command": {
          "id": "tcmd-fix-buoy-heard",
          "type": "buoy-sighting",
          "shipId": "late",
          "at": 9.2,
          "kind": "heard",
          "note": "听见夜鹭号车钟减速，桥位按时让出"
        }
      }
    ]
  }
];
})();
