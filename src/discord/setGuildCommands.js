import { ApplicationCommandOptionType } from "discord.js"

/**
 * @type {import("discord.js").ApplicationCommandDataResolvable[]}
 */
export const commandlist = [
    {
        name:"pl",
        description: "プレイヤーリストを表示します。",
    },
    {
        name:"playerinfo",
        defaultMemberPermissions:"Administrator",
        description: "特定プレイヤーの情報を取得します。(特定チャンネルのみ)",
        options:[
            {
                name:"gamertag",
                description: "対象プレイヤーのゲーマータグ",
                type: ApplicationCommandOptionType.String,
                required: true
            }
        ]
    },
    {
        name:"playerdeath",
        defaultMemberPermissions:"Administrator",
        description: "特定プレイヤーの死亡ログ取得します。(特定チャンネルのみ)",
        options:[
            {
                name:"gamertag",
                description: "対象プレイヤーのゲーマータグ",
                type: ApplicationCommandOptionType.String,
                required: true
            },
            {
                name: "limit",
                description: "取得制限(デフォルトは10)",
                type: ApplicationCommandOptionType.Integer,
                required:false
            }
        ]
    },
    {
        name: "log",
        defaultMemberPermissions: "Administrator",
        description: "サーバーログを取得する",
        options: [
            {
                name: "limit",
                description: "取得制限(デフォルトは10)",
                type: ApplicationCommandOptionType.Integer,
                required:false
            }
        ]
    },
    {
        name: "backup",
        defaultMemberPermissions: "Administrator",
        description: "バックアップ",
        options: [
            {
                name: "backup",
                description: "バックアップを実行する",
                type: ApplicationCommandOptionType.Subcommand,
                options: [
                    {
                        name: type,
                        description: "バックアップのタイプ",
                        type: ApplicationCommandOptionType.String,
                        required:true,
                        choices: [
                            {name:"差分バックアップ",value:"diffBackup"},
                            {name:"フルバックアップ",value:"fullBackup"}
                        ]
                    }
                ]
            },
            {
                name: "restore",
                description: "復元する",
                type:ApplicationCommandOptionType.Subcommand,
                options: [
                    {
                        name: "target",
                        description: "復元するバックアップ",
                        type: ApplicationCommandOptionType.String,
                        autocomplete: true,
                        required: true
                    }
                ]
            },
            {
                name: "export",
                description: "エクスポートする",
                type:ApplicationCommandOptionType.Subcommand,
                options: [
                    {
                        name: "target",
                        description: "エクスポートするバックアップ",
                        type: ApplicationCommandOptionType.String,
                        autocomplete: true,
                        required: true
                    }
                ]
            },
            {
                name: "list",
                description: "バックアップリスト",
                type: ApplicationCommandOptionType.Subcommand,
            }
        ]
    },
    {
        name: "blockevent",
        description: "ブロックログを取得",
        defaultMemberPermissions: "Administrator",
        options: [
            {
                name: "type",
                description: "イベントタイプで絞り込み",
                type: ApplicationCommandOptionType.Integer,
                choices: [
                    {name: "設置",value: 0},
                    {name: "破壊",value: 1},
                    {name: "爆発による破壊",value: 2}
                ],
            },
            {
                name: "player",
                description: "プレイヤーで絞り込み",
                type:ApplicationCommandOptionType.String,
            },
            {
                name: "block",
                description: "ブロックで絞り込み",
                type: ApplicationCommandOptionType.String,
                autocomplete:true
            },
            {
                name: "dontskiptntlog",
                description: "TNTログをスキップしない",
                type: ApplicationCommandOptionType.Boolean
            }
        ]
    },
    {
        name: "debug",
        description: "デバッグ操作",
        defaultMemberPermissions: "Administrator",
        options: [
            {
                name: "walcheckpoint",
                description: "WalCheckpointを実行します",
                type: ApplicationCommandOptionType.Subcommand,
                options: [
                    {
                        name: "mode",
                        description: "WalCheckpointのモード",
                        type: ApplicationCommandOptionType.String,
                        autocomplete: true
                    }
                ]
            },
            {
                name: "update",
                description: "アップデート系操作",
                type: ApplicationCommandOptionType.SubcommandGroup,
                options: [
                    {
                        name: "check",
                        description: "アップデートをチェック",
                        type: ApplicationCommandOptionType.Subcommand
                    },
                    {
                        name: "startupdate",
                        description: "アップデートを開始",
                        type: ApplicationCommandOptionType.Subcommand
                    }
                ]
            },
            {
                name: "forcerestart",
                description: "BDSを強制再起動します",
                type: ApplicationCommandOptionType.Subcommand,
            },
            {
                name: "info",
                description: "デバッグ情報を取得する",
                type: ApplicationCommandOptionType.Subcommand
            }
        ]
    }
]
/**
 * 
 * @param {import("discord.js").Client} client 
 * @param {*} guildid 
 * @returns 
 */
export async function setCommands(client,guildid) {
    const res = await client.application.commands.set(commandlist,String(guildid))
    return res
}
