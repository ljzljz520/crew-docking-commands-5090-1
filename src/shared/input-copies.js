/* 自动生成：由 tools/build-copies.mjs 从 inputs/*.json 生成，请勿手改 */
(function () {
  'use strict';
  const BK = globalThis.BK || (globalThis.BK = {});
  BK.INPUT_COPIES = [
  {
    "id": "command-copy.early-departure",
    "title": "回归输入副本：先系首缆，再尝试提前离位（必要缆位未齐）",
    "scenarioId": "early-departure-drill",
    "description": "覆盖“先系首缆再尝试提前离位”的回归局面：巡航减速对位后仅在 R_BOW 系好首缆 rope-bow-1，尾缆位始终空缺；随后下达高速车令尝试提前离位并结算。靠泊成绩必须由必要缆位状态独立复算为未完成，且与引擎成绩单一致。",
    "tags": [
      "regression",
      "early-departure",
      "incomplete",
      "independent-recompute"
    ],
    "commands": [
      {
        "at": 0,
        "command": {
          "type": "throttle",
          "value": 1
        }
      },
      {
        "at": 7,
        "command": {
          "type": "brake",
          "amount": 0.5
        }
      },
      {
        "at": 7.6,
        "command": {
          "type": "line-order",
          "slot": "bow",
          "bollardId": "R_BOW",
          "crewId": "crew-bow"
        }
      },
      {
        "at": 10.5,
        "command": {
          "type": "early-depart",
          "value": 2
        }
      },
      {
        "at": 13.5,
        "command": {
          "type": "settle",
          "reason": "early-departure-regression"
        }
      }
    ]
  },
  {
    "id": "command-copy.practice-stabilize",
    "title": "练习场景输入副本：新尾桩不可及 → 补站稳船 → 换位接尾缆",
    "scenarioId": "practice-stabilize",
    "description": "从练习场景试出的另一种情况：风向换位后新尾缆桩 R_STERN 超出全体船员可达半径（协作员陈岸在 R_MID 站位）。先在 R_MID 下补横缆 rope-mid-1 抑制漂移与艏摇，再安排陈岸沿右引桥步行到 ST_R_STERN，然后在 R_STERN 接尾缆 rope-stern-2；首缆 rope-bow-1 全程保持系紧。成绩单路径与分数轨迹与标准副本不同。",
    "tags": [
      "practice",
      "alt-situation",
      "add-stabilizer",
      "crew-move"
    ],
    "commands": [
      {
        "at": 0,
        "command": {
          "type": "throttle",
          "value": 1
        }
      },
      {
        "at": 7,
        "command": {
          "type": "brake",
          "amount": 0.5
        }
      },
      {
        "at": 7.6,
        "command": {
          "type": "line-order",
          "slot": "bow",
          "bollardId": "R_BOW",
          "crewId": "crew-bow"
        }
      },
      {
        "at": 9.2,
        "command": {
          "type": "line-order",
          "slot": "stern",
          "bollardId": "L_STERN",
          "crewId": "crew-stern"
        }
      },
      {
        "at": 13.8,
        "command": {
          "type": "recovery-choice",
          "path": "add-stabilizer"
        }
      },
      {
        "at": 14,
        "command": {
          "type": "line-order",
          "slot": "mid",
          "bollardId": "R_MID",
          "crewId": "crew-rover"
        }
      },
      {
        "at": 16.6,
        "command": {
          "type": "move-crew",
          "crewId": "crew-rover",
          "stationId": "ST_R_STERN"
        }
      },
      {
        "at": 19,
        "command": {
          "type": "line-order",
          "slot": "stern",
          "bollardId": "R_STERN",
          "crewId": "crew-rover"
        }
      },
      {
        "at": 22,
        "command": {
          "type": "settle",
          "reason": "practice-copy-check"
        }
      }
    ]
  },
  {
    "id": "command-copy.standard-wind-shift",
    "title": "标准局面输入副本：首缆系紧 → 尾缆脱落 → 松缆重靠",
    "scenarioId": "dual-bollard-ferry-wind-shift",
    "description": "验收规定局面的输入副本：巡航减速对位后先系首缆（R_BOW，老周），再系尾缆（L_STERN，小江）；t=12 风向改变并触发“首缆系紧后尾缆脱落”；陈岸在新尾桩 R_STERN 可达，按可达位置选择松缆重靠：暂松 rope-bow-1、在 R_STERN 重接尾缆 rope-stern-2、绞紧首缆，最后核对所有必要缆位结算。",
    "tags": [
      "main",
      "wind-shift",
      "bow-kept",
      "stern-fall",
      "slack-reberth"
    ],
    "commands": [
      {
        "at": 0,
        "command": {
          "type": "throttle",
          "value": 1
        }
      },
      {
        "at": 7,
        "command": {
          "type": "brake",
          "amount": 0.5
        }
      },
      {
        "at": 7.6,
        "command": {
          "type": "line-order",
          "slot": "bow",
          "bollardId": "R_BOW",
          "crewId": "crew-bow"
        }
      },
      {
        "at": 9.2,
        "command": {
          "type": "line-order",
          "slot": "stern",
          "bollardId": "L_STERN",
          "crewId": "crew-stern"
        }
      },
      {
        "at": 12.8,
        "command": {
          "type": "recovery-choice",
          "path": "slack-reberth"
        }
      },
      {
        "at": 13,
        "command": {
          "type": "slack-line",
          "ropeId": "rope-bow-1"
        }
      },
      {
        "at": 13.8,
        "command": {
          "type": "line-order",
          "slot": "stern",
          "bollardId": "R_STERN",
          "crewId": "crew-rover"
        }
      },
      {
        "at": 17,
        "command": {
          "type": "tighten-line",
          "ropeId": "rope-bow-1"
        }
      },
      {
        "at": 18,
        "command": {
          "type": "settle",
          "reason": "standard-copy-check"
        }
      }
    ]
  }
];
})();
