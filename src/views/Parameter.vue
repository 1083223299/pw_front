<template>
  <div class="parameter-page">

    <!-- =========================
         页面头部
         ========================= -->
    <section class="page-header">
      <div class="header-left">
        <div class="page-title">
          <div class="title-icon">
            <el-icon>
              <Collection />
            </el-icon>
          </div>
          <div class="title-text">
            <div class="eyebrow">PARAMETER CONTROL</div>
            <h1>参数管控</h1>
            <p>管理充值平台及平台下的具体配置</p>
          </div>
        </div>
      </div>


      <div class="header-actions">
        <el-button @click="openLossSetting">
          <el-icon>
            <Setting />
          </el-icon>
          差额限制
        </el-button>

        <el-button type="primary" @click="openAddPlatform">
          <el-icon>
            <Plus />
          </el-icon>
          添加平台
        </el-button>
      </div>
    </section>


    <!-- =========================
         数据概览
         ========================= -->
    <section class="summary-grid">
      <div class="summary-card">
        <div class="summary-icon blue">
          <el-icon>
            <Grid />
          </el-icon>
        </div>

        <div class="summary-info">
          <div class="summary-label">平台数量</div>
          <div class="summary-value">{{ platforms.length }}</div>
        </div>
      </div>


      <div class="summary-card">
        <div class="summary-icon green">
          <el-icon>
            <Setting />
          </el-icon>
        </div>

        <div class="summary-info">
          <div class="summary-label">配置数量</div>
          <div class="summary-value">{{ totalConfigCount }}</div>
        </div>

      </div>


      <div class="summary-card">
        <div class="summary-icon orange">
          <el-icon>
            <CircleCheck />
          </el-icon>
        </div>

        <div class="summary-info">
          <div class="summary-label">
            启用配置
          </div>
          <div class="summary-value">
            {{ enabledConfigCount }}
          </div>
        </div>
      </div>

      <div
          class="summary-card summary-card-link"
          @click="openRuleTool"
      >
        <div class="summary-icon orange">
          <el-icon>
            <Tools />
          </el-icon>
        </div>

        <div class="summary-info">
          <div class="summary-label">
            档位匹配工具
          </div>
          <div class="summary-desc">
            输入金额匹配最优档位
          </div>
        </div>

        <el-icon class="summary-arrow">
          <ArrowRight />
        </el-icon>
      </div>

      <!-- =========================
           网易实时商品中心
           ========================= -->
      <div
          class="summary-card summary-card-link netease-goods-card"
          @click="openNeteaseGoods"
      >
        <div class="summary-icon purple">
          <el-icon>
            <Goods />
          </el-icon>
        </div>

        <div class="summary-info">
          <div class="summary-label">
            网易实时商品中心
          </div>

          <div class="summary-desc">
            查看网易游戏全部实时商品
          </div>
        </div>

        <el-icon class="summary-arrow">
          <ArrowRight />
        </el-icon>
      </div>

      <!-- 抖音钻石母版：入口暂时隐藏，路由保留；恢复时把 showDouyinMaster 改回 true 即可 -->
      <div v-if="showDouyinMaster" class="summary-card summary-card-link douyin-master-card" @click="openDouyinMaster">
        <div class="summary-icon douyin"><UserFilled/></div>
        <div class="summary-info">
          <div class="summary-label">抖音钻石母版</div>
          <div class="summary-desc">管理登录母版、有效期及使用次数</div>
        </div>
        <el-icon class="summary-arrow"><ArrowRight /></el-icon>
      </div>

      <!-- Nordcurrent 商品中心：与网易实时商品中心同级 -->
      <div class="summary-card summary-card-link nordcurrent-goods-card" @click="openNordcurrent">
        <div class="summary-icon amber">
          <el-icon>
            <Shop />
          </el-icon>
        </div>
        <div class="summary-info">
          <div class="summary-label">Nordcurrent 商品中心</div>
          <div class="summary-desc">查看商品折扣、库存与商品 ID</div>
        </div>
        <el-icon class="summary-arrow"><ArrowRight /></el-icon>
      </div>

      <div
          class="summary-card summary-card-link"
          role="button"
          tabindex="0"
          @click="openTaobaoGoods"
          @keydown.enter.prevent="openTaobaoGoods"
          @keydown.space.prevent="openTaobaoGoods"
      >
        <div class="summary-icon amber"><el-icon><Shop /></el-icon></div>
        <div class="summary-info">
          <div class="summary-label">淘宝商品中心</div>
          <div class="summary-desc">查看商品并管理 SKU 配置</div>
        </div>
        <el-icon class="summary-arrow"><ArrowRight /></el-icon>
      </div>

    </section>


    <!-- =========================
         平台区域
         ========================= -->
    <section class="platform-section">
      <div class="section-title">
        <div>
          <h1>充值平台</h1>
          <p>选择平台进入具体配置管理</p>
        </div>
        <div class="section-tools">
          <el-input
              v-model="platformKeyword"
              class="platform-search"
              placeholder="搜索平台名称 / 编号"
              clearable
              @input="handleKeywordInput"
              @keyup.enter="handleKeywordSearch"
              @clear="handleKeywordSearch"
          >
            <template #prefix>
              <el-icon>
                <Search />
              </el-icon>
            </template>
          </el-input>
          <!-- 卡片 / 表格切换：与「网易实时商品中心」保持一致，默认卡片 -->
          <el-button-group class="platform-view-switch">
            <el-button
                size="small"
                :type="platformView === 'card' ? 'primary' : ''"
                @click="platformView = 'card'"
            >
              卡片
            </el-button>
            <el-button
                size="small"
                :type="platformView === 'table' ? 'primary' : ''"
                @click="platformView = 'table'"
            >
              表格
            </el-button>
          </el-button-group>
          <span class="platform-count">{{ platformLoading ? '加载中…' : `${platformTotal} 个平台` }}</span>
        </div>
      </div>


      <!-- =========================
           空状态
           ========================= -->
      <div
          v-if="!platformLoading && platforms.length === 0 && !platformKeyword.trim()"
          class="empty-state"
      >
        <div class="empty-icon">
          <el-icon>
            <Grid />
          </el-icon>
        </div>

        <h3>暂无充值平台</h3>
        <p>点击右上角「添加平台」创建第一个平台</p>
        <el-button type="primary" @click="openAddPlatform">
          <el-icon>
            <Plus />
          </el-icon>
          添加平台
        </el-button>
      </div>

      <div
          v-else-if="!platformLoading && platforms.length === 0"
          class="empty-state"
      >
        <div class="empty-icon">
          <el-icon>
            <Search />
          </el-icon>
        </div>

        <h3>未找到匹配平台</h3>
        <p>请更换平台名称、编号或平台 ID 重试</p>
      </div>


      <!-- =========================
           平台卡片（加载中占位骨架）
           ========================= -->
      <div
          v-else-if="platformView === 'card' && platformLoading && platforms.length === 0"
          class="platform-grid platform-grid-skeleton"
      >
        <div
            v-for="n in 10"
            :key="`platform-skeleton-${n}`"
            class="platform-card skeleton-card"
            aria-hidden="true"
        >
          <div class="skeleton-row">
            <div class="skeleton-block skeleton-icon"></div>
            <div class="skeleton-lines">
              <div class="skeleton-block skeleton-line skeleton-w-name"></div>
              <div class="skeleton-block skeleton-line skeleton-w-id"></div>
            </div>
          </div>
          <div class="skeleton-block skeleton-line skeleton-w-desc"></div>
          <div class="skeleton-divider"></div>
          <div class="skeleton-row skeleton-stat-row">
            <div class="skeleton-block skeleton-line skeleton-w-stat"></div>
            <div class="skeleton-divider skeleton-divider-v"></div>
            <div class="skeleton-block skeleton-line skeleton-w-stat"></div>
          </div>
          <div class="skeleton-divider"></div>
          <div class="skeleton-block skeleton-entry"></div>
          <div class="skeleton-block skeleton-entry"></div>
        </div>
      </div>

      <!-- =========================
           平台卡片
           ========================= -->
      <div v-else-if="platformView === 'card'" class="platform-grid">
        <div
            v-for="platform in platforms"
            :key="platform.id"
            class="platform-card"
        >

          <!-- =========================
               平台头部
               ========================= -->
          <div
              class="platform-top"
              @click.stop="editPlatform(platform)"
              title="点击编辑平台"
          >

            <div class="platform-icon-wrap">
              <div
                  class="platform-icon"
                  :class="[
                    `platform-icon-${platform.color || 'blue'}`,
                    { 'platform-icon-compact': (platform.icon || platform.name?.slice(0, 1) || 'P').length > 2 }
                  ]"
              >
                {{ platform.icon || platform.name?.slice(0, 1) || 'P' }}
              </div>

              <div class="edit-icon">
                <el-icon>
                  <Edit />
                </el-icon>
              </div>
            </div>


            <div class="platform-basic">
              <div class="platform-name-row">
                <h2 :title="platform.name">
                  {{ platform.name }}
                </h2>
                <span
                    class="platform-status"
                    :class="{
                    enabled:
                      platform.enabled !== false
                  }"
                >
                  <span class="status-dot"></span>
                  {{platform.enabled !== false ? '启用' : '停用' }}
                </span>
              </div>


              <!-- 支付类型与平台 ID 同行展示，避免挤占标题行导致长平台名被截断 -->
              <div class="platform-meta-row">
                <span class="platform-code">ID: {{ platform.id }}</span>
                <span class="platform-paytype" :title="`支付类型：${getPayTypeLabel(platform.payType)}`">
                  {{ getPayTypeLabel(platform.payType) }}
                </span>
              </div>
            </div>
          </div>


          <!-- =========================
               平台描述
               ========================= -->
          <div class="platform-description">
            {{ platform.description || '暂无平台描述' }}
          </div>


          <!-- =========================
               平台统计
               ========================= -->
          <div class="platform-stats">
            <div class="stat-item">
              <span class="stat-label">配置数量</span>
              <span class="stat-value">
                {{ getPlatformConfigCount(platform) }}
              </span>
            </div>

            <div class="stat-divider"></div>
            <div class="stat-item">
              <span class="stat-label">启用配置</span>
              <span class="stat-value">
                {{ getPlatformEnabledConfigCount(platform) }}
              </span>
            </div>
          </div>


          <!-- =========================
               底部操作
               ========================= -->
          <div class="platform-footer">
            <div class="footer-actions">
              <!-- 配置管理 -->
              <div
                  class="config-entry"
                  @click="openPlatform(platform)"
              >

                <div class="config-entry-left">
                  <div class="config-entry-icon">
                    <el-icon>
                      <Setting />
                    </el-icon>
                  </div>

                  <div>
                    <div class="config-entry-title">配置管理</div>
                    <div class="config-entry-desc">管理该平台的具体充值配置</div>
                  </div>
                </div>


                <el-icon class="config-arrow">
                  <ArrowRight />
                </el-icon>

              </div>

              <div
                  class="config-entry config-entry-auth"
                  @click="openProductAuthorization(platform)"
              >
                <div class="config-entry-left">
                  <div class="config-entry-icon auth-entry-icon">
                    <el-icon><Collection /></el-icon>
                  </div>
                  <div>
                    <div class="config-entry-title">商品授权</div>
                    <div class="config-entry-desc">
                      {{ getProductAuthCardStatus(platform) }}
                    </div>
                  </div>
                </div>
                <el-icon class="config-arrow"><ArrowRight /></el-icon>
              </div>

              <!-- 删除平台 -->
              <el-button
                  class="delete-platform-button"
                  link
                  type="danger"
                  @click.stop="deletePlatform(platform)"
              >

                <el-icon>
                  <Delete />
                </el-icon>
                删除平台
              </el-button>
            </div>
          </div>
        </div>
      </div>

      <!-- =========================
           平台表格（卡片 / 表格切换后的表格视图）
           ========================= -->
      <div v-else class="platform-table-wrap" v-loading="platformLoading">
        <el-table
            :data="platforms"
            row-key="id"
            border
            stripe
            class="platform-table"
        >
          <el-table-column label="平台" width="260" show-overflow-tooltip>
            <template #default="{ row }">
              <div class="platform-table-name">
                <div
                    class="platform-icon platform-table-icon"
                    :class="[
                      `platform-icon-${row.color || 'blue'}`,
                      { 'platform-icon-compact': (row.icon || row.name?.slice(0, 1) || 'P').length > 2 }
                    ]"
                >
                  {{ row.icon || row.name?.slice(0, 1) || 'P' }}
                </div>
                <div class="platform-table-name-copy">
                  <strong :title="row.name">{{ row.name }}</strong>
                  <span>{{ row.description || '暂无平台描述' }}</span>
                </div>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="平台 ID" width="90">
            <template #default="{ row }">
              <span class="platform-table-id">{{ row.id }}</span>
            </template>
          </el-table-column>
          <el-table-column label="状态" width="84">
            <template #default="{ row }">
              <span class="platform-table-status" :class="{ enabled: row.enabled !== false }">
                {{ row.enabled !== false ? '启用' : '停用' }}
              </span>
            </template>
          </el-table-column>
          <el-table-column label="支付类型" width="96" align="center">
            <template #default="{ row }">
              <span class="platform-paytype">{{ getPayTypeLabel(row.payType) }}</span>
            </template>
          </el-table-column>
          <el-table-column label="配置数量" width="96" align="center">
            <template #default="{ row }">
              <strong>{{ getPlatformConfigCount(row) }}</strong>
            </template>
          </el-table-column>
          <el-table-column label="启用配置" width="96" align="center">
            <template #default="{ row }">
              <strong>{{ getPlatformEnabledConfigCount(row) }}</strong>
            </template>
          </el-table-column>
          <el-table-column label="商品授权" min-width="240" show-overflow-tooltip>
            <template #default="{ row }">
              <span class="platform-table-auth">{{ getProductAuthCardStatus(row) }}</span>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="240" fixed="right" align="center">
            <template #default="{ row }">
              <div class="platform-table-actions">
                <el-button link type="primary" @click="openPlatform(row)">配置管理</el-button>
                <el-button link type="primary" @click="openProductAuthorization(row)">商品授权</el-button>
                <el-button link @click="editPlatform(row)">编辑</el-button>
                <el-button link type="danger" @click="deletePlatform(row)">删除</el-button>
              </div>
            </template>
          </el-table-column>
        </el-table>
      </div>
    </section>

    <el-dialog
        v-model="productAuthVisible"
        title="商品 Cookie 授权"
        width="580px"
        class="product-auth-dialog fixed-body-dialog"
        align-center
        :close-on-click-modal="true"
        :close-on-press-escape="true"
        :show-close="true"
        @open="refreshProductAuthProfile"
    >
      <div v-if="productAuthPlatform" class="product-auth-summary">
        <div class="platform-icon" :class="[`platform-icon-${productAuthPlatform.color || 'blue'}`, { 'platform-icon-compact': (productAuthPlatform.icon || productAuthPlatform.name?.slice(0, 1) || '').length > 2 }]">
          {{ productAuthPlatform.icon || productAuthPlatform.name?.slice(0, 1) }}
        </div>
        <div class="product-auth-summary-copy">
          <strong>{{ productAuthPlatform.name }}</strong>
          <span>商品 ID：{{ productAuthPlatform.id }}</span>
        </div>
        <el-tag v-if="productAuthProfile?.cookieCount" type="warning" effect="plain">登录状态未验证</el-tag>
        <el-tag v-else type="info" effect="plain">尚未读取 Cookie</el-tag>
      </div>
      <div class="product-auth-flow">
        <div
            class="product-auth-step"
            :class="{
              'is-done': Boolean(productAuthUrl),
              'is-current': !productAuthUrl
            }"
        >
          <span>1</span>
          <strong>填写地址</strong>
        </div>
        <div class="product-auth-step">
          <span>2</span>
          <strong>登录平台</strong>
        </div>
        <div class="product-auth-step">
          <span>3</span>
          <strong>读取 Cookie</strong>
        </div>
      </div>
      <div class="product-auth-state">
        <div class="product-auth-state-copy">
          <span class="product-auth-state-label">Cookie 状态 · 登录状态未验证</span>
          <span v-if="productAuthProfile?.cookieCount">
            检测到 {{ productAuthProfile.cookieCount }} 条 · 最近读取 {{ formatProductAuthDate(productAuthProfile.extractedAt) }}
          </span>
          <span v-else>尚未读取 Cookie</span>
        </div>
        <el-button
            v-if="productAuthProfile?.cookieCount"
            :disabled="openingProductAuth"
            @click="showProductCookie"
        >
          查看 Cookie
        </el-button>
      </div>
      <el-form class="product-auth-form" label-position="top">
        <el-form-item label="平台官方登录地址">
          <el-input
              v-model="productAuthUrl"
              placeholder="请输入此商品对应平台的官方 HTTPS 地址"
              clearable
              @keyup.enter="launchProductAuthorization"
          />
          <div class="form-tip">
            仅用于当前商品 · 允许域名：{{ getProductAuthDomainHint(productAuthPlatform) }}
          </div>
        </el-form-item>
      </el-form>
      <div class="product-auth-privacy">
        <span class="product-auth-privacy-mark" aria-hidden="true">i</span>
        登录将在独立窗口进行，不会读取或保存账号密码。
      </div>
      <template #footer>
        <el-button @click="productAuthVisible = false">关闭</el-button>
        <el-button type="primary" :loading="openingProductAuth" @click="launchProductAuthorization">
          {{ productAuthProfile?.cookieCount ? '打开 / 继续登录' : '打开登录窗口' }}
        </el-button>
      </template>
    </el-dialog>

    <el-dialog
        v-model="productCookieDialogVisible"
        class="product-cookie-dialog-shell fixed-body-dialog"
        :title="`${productAuthPlatform?.name || '商品'} · Cookie 明细`"
        width="min(920px, calc(100vw - 32px))"
        align-center
        append-to-body
        destroy-on-close
        :close-on-click-modal="true"
        :close-on-press-escape="true"
        @closed="clearProductCookieDialog"
    >
      <div v-if="productCookieData" class="product-cookie-dialog">
        <div class="product-cookie-toolbar">
          <div class="product-cookie-summary">
            <div class="product-cookie-count">
              <strong>{{ productCookieData.cookies.length }}</strong>
              <span>条 Cookie</span>
            </div>
            <div class="product-cookie-summary-copy">
              <strong>最近读取</strong>
              <span>{{ formatProductAuthDate(productCookieData.extractedAt) }}</span>
            </div>
          </div>
          <div class="product-cookie-actions">
            <el-input
                v-model="productCookieSearch"
                class="product-cookie-search"
                placeholder="搜索 Key / Value / 域名"
                clearable
            >
              <template #prefix><el-icon><Search /></el-icon></template>
            </el-input>
            <el-button @click="copyProductCookie(productCookieData.cookieHeader, '全部 Cookie')">复制全部 Cookie</el-button>
            <el-button type="primary" @click="copyProductCookie(JSON.stringify(productCookieData.cookies, null, 2), 'Cookie JSON')">
              复制完整 JSON
            </el-button>
          </div>
        </div>
        <div class="product-cookie-table-wrap">
          <el-table
              class="product-cookie-table"
              :data="filteredProductCookies"
              max-height="min(52vh, 470px)"
              stripe
              empty-text="没有匹配的 Cookie"
          >
            <el-table-column label="Key" width="190">
              <template #default="{ row }">
                <span class="cookie-key" :title="`${row.domain}${row.path}`">{{ row.name }}</span>
              </template>
            </el-table-column>
            <el-table-column label="Value" min-width="300">
              <template #default="{ row }">
                <span class="cookie-value" :title="row.value">{{ row.value }}</span>
              </template>
            </el-table-column>
            <el-table-column label="操作" width="82" align="right">
              <template #default="{ row }">
                <el-button class="cookie-copy-btn" size="small" text type="primary" @click="copyProductCookie(row.value, row.name)">
                  复制
                </el-button>
              </template>
            </el-table-column>
          </el-table>
        </div>
      </div>
      <el-skeleton v-else-if="productCookieLoading" :rows="6" animated />
      <template #footer>
        <el-button @click="productCookieDialogVisible = false">关闭</el-button>
      </template>
    </el-dialog>

    <!-- =========================
         添加 / 编辑平台弹窗
         ========================= -->
    <el-dialog
        v-model="platformDialogVisible"
        :title="platformDialogTitle"
        width="620px"
        destroy-on-close
        class="platform-dialog fixed-body-dialog"
        align-center
    >

      <div class="dialog-description">

        {{
          platformForm.id
              ? '修改当前平台的信息'
              : '选择需要添加的充值平台'
        }}

      </div>


      <el-form
          ref="platformFormRef"
          :model="platformForm"
          label-position="top"
      >

        <!-- =========================
             添加时选择平台
             ========================= -->
        <el-form-item
            v-if="!platformForm.id"
            label="平台类型"
        >

          <el-select
              v-model="platformForm.platformType"
              popper-class="platform-select-dropdown"
              placeholder="请选择平台"
              style="width: 100%"
              @change="handlePlatformTypeChange"
          >

            <el-option
                v-for="item in platformOptions"
                :key="item.code"
                :label="item.name"
                :value="item.code"
            >

              <div class="platform-option">

                <div
                    class="platform-option-icon"
                  :class="[
                    `platform-icon-${item.color}`,
                    { 'platform-icon-compact': item.icon.length > 2 }
                  ]"
                >
                {{ item.icon }}
                </div>

                <div>
                  <div class="platform-option-name">{{ item.name }}</div>
                  <div class="platform-option-code">{{ item.code }}</div>
                </div>
              </div>

            </el-option>
          </el-select>
          <div class="form-tip">目前支持</div>
        </el-form-item>


        <!-- =========================
             编辑时显示平台类型
             ========================= -->
        <el-form-item v-else label="平台类型">
          <div class="selected-platform">
            <div
                class="selected-platform-icon"
                :class="[
                  `platform-icon-${platformForm.color || 'blue'}`,
                  { 'platform-icon-compact': (platformForm.icon || 'P').length > 2 }
                ]"
            >
              {{ platformForm.icon || 'P' }}
            </div>

            <div>
              <div class="selected-platform-name">
                {{ getPlatformOptionName(platformForm.flag) }}
              </div>
            </div>
          </div>
          <div class="form-tip">平台类型创建后不可修改</div>
        </el-form-item>


        <!-- =========================
             平台名称
             ========================= -->
        <el-form-item label="平台名称">
          <el-input
              v-model="platformForm.name"
              placeholder="例如：Soul"
              maxlength="30"
              show-word-limit
          />
        </el-form-item>

        <!-- =========================
             平台图标
             ========================= -->
        <el-form-item label="平台图标">
          <div class="icon-input-row">
            <div
                class="preview-platform-icon"
                :class="[
                  `platform-icon-${platformForm.color || 'blue'}`,
                  { 'platform-icon-compact': (platformForm.icon || 'P').length > 2 }
                ]"
            >
              {{ platformForm.icon || 'P' }}
            </div>

            <el-input
                v-model="platformForm.icon"
                placeholder="例如：S"
                maxlength="4"
            />
          </div>
        </el-form-item>


        <!-- =========================
             平台描述
             ========================= -->
        <el-form-item
            label="平台描述"
        >

          <el-input
              v-model="platformForm.description"
              type="textarea"
              :rows="3"
              placeholder="例如：Soul 充值参数配置"
              maxlength="100"
              show-word-limit
          />

        </el-form-item>


        <!-- =========================
             平台状态
             ========================= -->
        <el-form-item
            v-if="platformForm.id"
            label="平台状态"
        >
          <div class="switch-row">
            <el-switch
                v-model="platformForm.enabled"
                active-text="启用"
                inactive-text="停用"
            />
          </div>
        </el-form-item>

        <!-- =========================
             支付类型（平台单选，平台下商品共用；派单按此过滤设备）
             ========================= -->
        <el-form-item label="支付类型">
          <el-radio-group v-model="platformForm.payType" class="pay-type-radio">
            <el-radio-button
                v-for="item in payTypeOptions"
                :key="item.value"
                :value="item.value"
            >{{ item.label }}</el-radio-button>
          </el-radio-group>
          <div class="form-tip">该平台下所有商品共用此支付类型，派单时只在当前优先级档的候选设备里按它过滤，不会跨档回落</div>
        </el-form-item>

        <!-- =========================
             绑定设备（充值平台与安卓设备的派单绑定）
             ========================= -->
        <el-form-item label="绑定设备">
          <el-select
              v-model="platformForm.deviceIds"
              multiple
              filterable
              default-first-option
              collapse-tags
              collapse-tags-tooltip
              clearable
              :loading="platformDeviceLoading"
              placeholder="从设备列表搜索并选择 deviceId，可多选"
              style="width: 100%"
              @change="markDeviceSelectionDirty"
              @clear="markDeviceSelectionDirty"
          >
            <el-option
                v-for="device in platformDeviceOptions"
                :key="device.deviceId"
                :label="device.deviceId"
                :value="device.deviceId"
            >
              <div style="display:flex;align-items:center;justify-content:space-between;gap:12px">
                <span>{{ device.deviceId }}</span>
                <span :style="{ fontSize: '11px', color: device.online ? '#22a06b' : 'var(--app-text-muted)' }">
                  {{ device.online ? '在线' : '离线' }}
                </span>
              </div>
            </el-option>
          </el-select>
          <div class="form-tip">
            留空或清空 = 不限制设备，按上游公司组 / 派单策略派单；选中后该平台仅从这些安卓设备派单。
            设备列表按当前登录租户从 android_device/list 读取，请从列表中选择 deviceId，不要手填手机号 / 支付宝账号；平台与设备的绑定关系统一在此维护。
          </div>
        </el-form-item>
      </el-form>

      <template #footer>
        <el-button @click="platformDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="savingPlatform" @click="savePlatform">保存平台</el-button>
      </template>
    </el-dialog>

    <!-- =========================
         全局差额亏损限制
         ========================= -->
    <el-dialog
        v-model="lossDialogVisible"
        title="差额亏损限制"
        width="480px"
        destroy-on-close
        class="fixed-body-dialog"
        align-center
    >
      <el-form label-position="top">
        <el-form-item label="推送 URL">
          <el-input
              v-model="lossForm.pushUrl"
              placeholder="请输入上游回调推送地址"
              clearable
          />
        </el-form-item>

        <el-form-item label="限制模式">
          <el-radio-group v-model="lossForm.lossLimitMode">
            <el-radio :value="1">固定差额（元）</el-radio>
            <el-radio :value="2">百分比</el-radio>
          </el-radio-group>
        </el-form-item>

        <el-form-item v-if="lossForm.lossLimitMode === 1" label="允许亏损固定金额（元）">
          <el-input-number
              v-model="lossForm.lossLimitFixed"
              :min="0"
              :step="0.01"
              :precision="2"
              controls-position="right"
              style="width: 100%"
          />
        </el-form-item>

        <el-form-item v-if="lossForm.lossLimitMode === 2" label="允许亏损百分比（%）">
          <el-input-number
              v-model="lossForm.lossLimitPercent"
              :min="0"
              :max="100"
              :step="1"
              :precision="2"
              controls-position="right"
              style="width: 100%"
          />
        </el-form-item>

        <div class="form-tip">
          只拦截亏损：实付高于成交价时才校验；规格可单独覆盖全局限制。
        </div>
      </el-form>

      <template #footer>
        <el-button @click="lossDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="lossSaving" @click="saveLossSetting">保存限制</el-button>
      </template>
    </el-dialog>

  </div>
</template>


<script>
import {
  Plus,
  Grid,
  Setting,
  CircleCheck,
  ArrowRight,
  Edit,
  Delete,
  Search,
  Tools,
  Goods,
  UserFilled,
  Shop,
  Collection
} from '@element-plus/icons-vue'


import {
  ElMessage,
  ElMessageBox,
} from 'element-plus'


import {
  platformList,
  platformSave,
  platformDelete,
  androidDeviceList,
  platformDeviceList,
  platformDeviceSave,
  outerSettingGet,
  outerSettingSave,
} from '@/api/api.js'
import { useAuthStore } from '@/stores/auth'


// ======================================================
// 默认平台
// ======================================================
const PLATFORM_OPTIONS = [
  {
    name: 'Soul',
    code: 'soul',
    description: 'Soul 充值参数配置',
    icon: 'S',
    color: 'blue',
  },
  {
    name: '蛋仔派对',
    code: 'eggie',
    description: '蛋仔派对充值参数配置',
    icon: '蛋',
    color: 'orange',
  },
  {
    name: '小红书',
    code: 'xhs',
    description: '小红书充值参数配置',
    icon: '红',
    color: 'red',
  },
  {
    name: '他趣',
    code: 'taqu',
    description: '他趣充值参数配置',
    icon: '趣',
    color: 'purple',
  },
  {
    name: '克拉漫播',
    code: 'klmb',
    description: '克拉漫播充值参数配置',
    icon: '克',
    color: 'green',
  },
  {
    name: '第五人格',
    code: 'd5rg',
    description: '第五人格充值参数配置',
    icon: '五',
    color: 'purple',
  },
  {
    name: '梦幻西游',
    code: 'mhxy',
    description: '梦幻西游充值参数配置',
    icon: '梦',
    color: 'blue',
  },
  {
    name: '永劫无间-直充',
    code: 'yjwj_c',
    description: '永劫无间直充参数配置',
    icon: '劫-直充',
    color: 'orange',
  },
  {
    name: '永劫无间-手游',
    code: 'yjwj_m',
    description: '永劫无间手游参数配置',
    icon: '劫-手游',
    color: 'blue',
  },
  {
    name: '大话手游',
    code: 'dhxy_m',
    description: '大话手游参数配置',
    icon: '大话手游',
    color: 'blue',
  },
  {
    name: '快手',
    code: 'kuai',
    description: '快手参数配置',
    icon: '快',
    color: 'orange',
  },
  {
    name: '抖音钻石',
    code: 'douyin',
    description: '抖音钻石参数配置',
    icon: '钻',
    color: 'black',
  },
]

const PRODUCT_AUTH_DOMAINS = {
  xhs: ['xiaohongshu.com', 'xhscdn.com'],
  soul: ['soulapp.cn'],
  taqu: ['taqu.cn'],
  klmb: ['kelam.cn', 'klmb.com'],
  kuai: ['kuaishou.com'],
  douyin: ['douyin.com', 'iesdouyin.com'],
  eggie: ['163.com', 'ds.163.com', 'pay.163.com'],
  d5rg: ['163.com', 'ds.163.com', 'pay.163.com'],
  mhxy: ['163.com', 'ds.163.com', 'pay.163.com'],
  mhxy_m: ['163.com', 'ds.163.com', 'pay.163.com'],
  yjwj_c: ['163.com', 'ds.163.com', 'pay.163.com'],
  yjwj_m: ['163.com', 'ds.163.com', 'pay.163.com'],
  dhxy_m: ['163.com', 'ds.163.com', 'pay.163.com'],
}

// 充值平台「卡片 / 表格」视图的本地缓存键：刷新页面或重启客户端后仍保持上次选择
const STORAGE_PLATFORM_VIEW = 'param_platform_view'

// 读取上次选择的视图；只接受 card / table，非法值或读取失败一律回退到卡片（默认）
function readPlatformViewPreference() {
  try {
    const saved = localStorage.getItem(STORAGE_PLATFORM_VIEW)
    return saved === 'table' ? 'table' : 'card'
  } catch (error) {
    console.warn('读取充值平台视图设置失败:', error)
    return 'card'
  }
}

// 写入视图选择；localStorage 不可用时只忽略，不影响页面正常切换
function savePlatformViewPreference(view) {
  try {
    localStorage.setItem(STORAGE_PLATFORM_VIEW, view === 'table' ? 'table' : 'card')
  } catch (error) {
    console.warn('保存充值平台视图设置失败:', error)
  }
}

// 平台支付类型枚举，与后端约定一致：alipay 支付宝 / wechat 微信 / web 网页
const PAY_TYPE_OPTIONS = [
  { value: 'alipay', label: '支付宝' },
  { value: 'wechat', label: '微信' },
  { value: 'web', label: '网页' },
]
const PAY_TYPE_VALUES = PAY_TYPE_OPTIONS.map(item => item.value)

export default {

  name: 'Parameter',

  components: {
    UserFilled,
    Shop,
    Tools,
    Goods,
    Plus,
    Grid,
    Setting,
    CircleCheck,
    ArrowRight,
    Edit,
    Delete,
    Search,
    Collection,
  },


  data() {

    return {
      // 功能入口开关：抖音钻石母版入口暂时隐藏（路由保留，地址仍可直接访问）
      showDouyinMaster: false,

      // ==================================================
      // 平台
      // ==================================================
      platforms: [],

      // 平台搜索关键词，直接透传给平台列表接口
      platformKeyword: '',
      platformTotal: 0,
      platformLoading: false,
      // 充值平台展示方式：card 卡片（默认）/ table 表格，仅影响展示，不影响数据与交互；初值取本地缓存
      platformView: readPlatformViewPreference(),
      searchTimer: null,
      requestSeq: 0,

      // ==================================================
      // 配置
      // ==================================================
      configs: [],
      // ==================================================
      // 平台类型
      // ==================================================
      platformOptions: PLATFORM_OPTIONS,
      // 支付类型选项（模板里用平台单选、卡片与表格回显）
      payTypeOptions: PAY_TYPE_OPTIONS,
      // ==================================================
      // 平台弹窗
      // ==================================================
      platformDialogVisible: false,
      platformDialogTitle: '添加平台',
      savingPlatform: false,

      // 全局差额亏损限制弹窗
      lossDialogVisible: false,
      lossSaving: false,
      lossForm: {
        pushUrl: '',
        lossLimitMode: 1,
        lossLimitFixed: 0,
        lossLimitPercent: 0,
      },

      // ==================================================
      // 平台表单
      // ==================================================
      platformForm: {
        id: '',
        platformType: '',
        name: '',
        code: '',
        flag: '',
        description: '',
        icon: '',
        color: 'blue',
        enabled: true,
        // 平台支付类型（单选）：alipay / wechat / web，平台下商品共用，旧数据默认支付宝
        payType: 'alipay',
        // 该平台绑定的安卓设备号；通过 platform_device 接口读写
        deviceIds: [],
      },

      // ==================================================
      // 平台绑定设备（弹窗内）
      // ==================================================
      platformDeviceOptions: [],
      platformDeviceLoading: false,
      // 只有用户主动改动过设备选择才提交全量覆盖，避免误清空已有绑定
      deviceSelectionDirty: false,

      productAuthVisible: false,
      productAuthPlatform: null,
      productAuthUrl: '',
      openingProductAuth: false,
      productAuthProfile: null,
      productCookieDialogVisible: false,
      productCookieLoading: false,
      productCookieData: null,
      productCookieSearch: '',
    }
  },

  watch: {
    // 卡片 / 表格切换后写入本地缓存，下次进页面自动恢复上次视图
    platformView(value) {
      savePlatformViewPreference(value)
    },
  },


  computed: {
    // ==================================================
    // 总配置数量
    // ==================================================
    totalConfigCount() {
      return this.platforms.reduce((sum, p) => sum + (p.configs?.length || 0), 0)
    },

    // ==================================================
    // 启用配置数量
    // ==================================================
    enabledConfigCount() {
      return this.platforms.reduce((sum, p) => sum + (p.configs || []).filter(c => c.enabled !== false).length, 0)
    },

    filteredProductCookies() {
      const list = this.productCookieData?.cookies || []
      const keyword = String(this.productCookieSearch || '').trim().toLowerCase()
      if (!keyword) return list
      return list.filter((item) => [item.name, item.value, item.domain, item.path]
          .some((value) => String(value ?? '').toLowerCase().includes(keyword)))
    },

  },


  created() {
    this.fetchPlatforms()
    window.addEventListener('focus', this.refreshProductAuthProfile)
  },

  beforeUnmount() {
    window.removeEventListener('focus', this.refreshProductAuthProfile)
    if (this.searchTimer) {
      clearTimeout(this.searchTimer)
      this.searchTimer = null
    }
  },


  methods: {

    // =========================
    // 全局差额亏损限制
    // =========================
    async openLossSetting() {
      this.lossDialogVisible = true

      try {
        const res = await outerSettingGet()
        this.lossForm = {
          pushUrl: res?.pushUrl || '',
          lossLimitMode: Number(res?.lossLimitMode || 1),
          lossLimitFixed: Number(res?.lossLimitFixed ?? 0),
          lossLimitPercent: Number(res?.lossLimitPercent ?? 0),
        }
      } catch (error) {
        console.error('读取差额限制失败:', error)
        ElMessage.error(error?.message || '读取差额限制失败')
      }
    },

    async saveLossSetting() {
      const mode = Number(this.lossForm.lossLimitMode)

      if (![1, 2].includes(mode)) {
        ElMessage.warning('请选择差额限制模式')
        return
      }

      const fixed = Number(this.lossForm.lossLimitFixed || 0)
      const percent = Number(this.lossForm.lossLimitPercent || 0)

      if (mode === 1 && fixed < 0) {
        ElMessage.warning('固定差额不能小于 0 元')
        return
      }

      if (mode === 2 && (percent < 0 || percent > 100)) {
        ElMessage.warning('百分比需在 0 - 100 之间')
        return
      }

      this.lossSaving = true
      try {
        await outerSettingSave({
          pushUrl: this.lossForm.pushUrl.trim(),
          lossLimitMode: mode,
          lossLimitFixed: mode === 1 ? fixed : 0,
          lossLimitPercent: mode === 2 ? percent : 0,
        })
        ElMessage.success('差额限制已保存')
        this.lossDialogVisible = false
      } catch (error) {
        console.error('保存差额限制失败:', error)
        ElMessage.error(error?.message || '保存差额限制失败')
      } finally {
        this.lossSaving = false
      }
    },

    openRuleTool() {
      this.$router.push({ name: 'RechargeRuleTool' })
    },

    openProductAuthorization(platform) {
      const savedUrl = localStorage.getItem(`product_auth_url:${platform.id}`)
      const fallbackUrl = String(savedUrl || '').trim()
      this.productAuthPlatform = platform
      this.productAuthUrl = fallbackUrl
      this.refreshProductAuthProfile()
      this.productAuthVisible = true
    },

    getProductAuthProfile(platform = this.productAuthPlatform) {
      if (!platform) return null
      try {
        const authStore = useAuthStore()
        const tenantId = String(authStore.tenantId || '')
        const targetId = `platform-${platform.id}`
        const raw = localStorage.getItem(`authorization_profile:product:${tenantId}:${targetId}`)
        return raw ? JSON.parse(raw) : null
      } catch (error) {
        console.warn('读取商品 Cookie 状态失败:', error)
        return null
      }
    },

    getProductAuthCardStatus(platform) {
      const profile = this.getProductAuthProfile(platform)
      return profile?.cookieCount
        ? `本机记录 ${profile.cookieCount} 条 Cookie · 登录状态未验证，点击查看或继续登录`
        : '首次填写登录地址，之后可直接打开会话'
    },

    refreshProductAuthProfile() {
      this.productAuthProfile = this.getProductAuthProfile()
    },

    formatProductAuthDate(value) {
      if (!value) return '未知'
      const date = new Date(value)
      return Number.isNaN(date.getTime())
        ? String(value)
        : date.toLocaleString('zh-CN', { hour12: false })
    },

    async showProductCookie() {
      if (!this.productAuthPlatform) return
      this.productCookieDialogVisible = true
      this.productCookieLoading = true
      this.productCookieData = null
      this.productCookieSearch = ''
      try {
        const authStore = useAuthStore()
        const result = await window.authorizationBrowser?.getCompanyCredentials?.({
          provider: 'product',
          tenantId: String(authStore.tenantId || ''),
          targetId: `platform-${this.productAuthPlatform.id}`,
        })
        if (!result) throw new Error('当前桌面端不支持直接查看 Cookie，请重启应用后重试')
        this.productCookieData = result
        const key = `authorization_profile:product:${result.tenantId}:${result.targetId}`
        const profile = {
          cookieCount: result.cookieCount,
          fingerprint: result.fingerprint,
          extractedAt: result.extractedAt,
          currentUrl: result.currentUrl,
          syncStatus: 'local',
        }
        localStorage.setItem(key, JSON.stringify(profile))
        this.productAuthProfile = profile
      } catch (error) {
        console.error('读取商品 Cookie 明细失败:', error)
        ElMessage.error(error?.message || '读取商品 Cookie 失败')
        this.productCookieDialogVisible = false
      } finally {
        this.productCookieLoading = false
      }
    },

    async copyProductCookie(text, label) {
      if (!text) return
      try {
        await navigator.clipboard.writeText(text)
        ElMessage.success(`已复制${label}`)
      } catch (error) {
        console.error('复制商品 Cookie 失败:', error)
        ElMessage.error('复制失败，请检查剪贴板权限')
      }
    },

    clearProductCookieDialog() {
      this.productCookieData = null
      this.productCookieSearch = ''
    },

    getProductAuthDomainHint(platform) {
      const code = String(platform?.code || platform?.platformType || '').trim()
      const domains = PRODUCT_AUTH_DOMAINS[code]
      return domains?.length ? domains.join(' / ') : '该商品平台官方域名'
    },

    async launchProductAuthorization() {
      const platform = this.productAuthPlatform
      const api = window.authorizationBrowser?.openAuthorizationWindow
      if (!platform) return
      if (!api) {
        ElMessage.warning('商品授权仅支持桌面端')
        return false
      }
      let url
      try {
        url = new URL(this.productAuthUrl.trim())
        const code = String(platform.code || platform.platformType || '').trim()
        const allowedHosts = PRODUCT_AUTH_DOMAINS[code] || []
        const allowed = allowedHosts.length
          ? allowedHosts.some(domain =>
              url.hostname === domain || url.hostname.endsWith(`.${domain}`)
            )
          : url.hostname.length > 0
        if (url.protocol !== 'https:' || !allowed) throw new Error('链接无效')
        if (!allowedHosts.length) {
          ElMessage.info(`未配置「${platform.name}」的官方域名白名单，请确认地址确属该平台`)
        }
      } catch {
        ElMessage.warning(`请输入${platform.name}官方 HTTPS 登录链接`)
        return false
      }

      this.openingProductAuth = true
      try {
        localStorage.setItem(`product_auth_url:${platform.id}`, url.href)
        const authStore = useAuthStore()
        await api({
          provider: 'product',
          tenantId: String(authStore.tenantId || ''),
          targetId: `platform-${platform.id}`,
          targetName: platform.name,
          url: url.href,
          allowedHosts: (PRODUCT_AUTH_DOMAINS[String(platform.code || platform.platformType || '').trim()] || []),
        })
        return true
      } catch (error) {
        ElMessage.error(error?.message || '打开商品授权窗口失败')
        return false
      } finally {
        this.openingProductAuth = false
      }
    },

    // 打开网易实时商品中心
    openNeteaseGoods() {
      this.$router.push({
        name: 'NeteaseGoods'
      })
    },

    // 打开抖音钻石母版管理
    openDouyinMaster() {
      this.$router.push({ name: 'DouyinMaster' })
    },

    // 打开 Nordcurrent 商品中心
    openNordcurrent() {
      this.$router.push({ name: 'NordcurrentGoods' })
    },

    openTaobaoGoods() {
      this.$router.push({ name: 'TaobaoGoods' })
    },

    handleKeywordInput() {
      if (this.searchTimer) {
        clearTimeout(this.searchTimer)
      }
      this.searchTimer = setTimeout(() => {
        this.fetchPlatforms()
      }, 300)
    },

    handleKeywordSearch() {
      if (this.searchTimer) {
        clearTimeout(this.searchTimer)
        this.searchTimer = null
      }
      this.fetchPlatforms()
    },

    async fetchPlatforms() {
      const keyword = this.platformKeyword.trim()
      const seq = ++this.requestSeq
      this.platformLoading = true

      try {
        const res = await platformList({
          pageIndex: 1,
          pageSize: 100,
          keyword,
        })

        if (seq !== this.requestSeq) return

        const list = res?.list || []

        this.platforms = list.map(p => {
          const flag = p.sopFlag || ''
          const option = PLATFORM_OPTIONS.find(item => item.code === flag)

          return {
            id: p.id,
            name: p.sopName,
            code: p.sopCode || '',
            flag,
            description: p.sopDescription,
            // 优先前端定义，其次后端，最后兜底
            icon: option?.icon || p.sopIcon || p.sopName?.slice(0, 1) || 'P',
            color: option?.color || p.sopColor || 'blue',
            rawIcon: p.sopIcon || '',
            rawColor: p.sopColor || 'blue',
            enabled: p.sopEnabled !== false,
            payType: PAY_TYPE_VALUES.includes(p.payType) ? p.payType : 'alipay',
            createdAt: p.createdAt,
            updatedAt: p.updatedAt,
            configs: (p.configs || []).map(c => ({
              id: c.id,
              platformId: c.socPlatformId,
              name: c.socName,
              key: c.socKey,
              faceValue: c.socFaceValue,
              amount: c.socAmount,
              description: c.socDescription,
              enabled: c.socEnabled !== false,
            })),
          }
        })
        this.platformTotal = Number.isFinite(Number(res?.total)) ? Number(res.total) : list.length
      } catch (error) {
        if (seq !== this.requestSeq) return
        console.error('获取平台失败:', error)
        ElMessage.error(error?.message || '获取平台失败')
      } finally {
        if (seq === this.requestSeq) {
          this.platformLoading = false
        }
      }
    },

    // ==================================================
    // 打开添加平台
    // ==================================================
    openAddPlatform() {
      this.platformDialogTitle = '添加平台'
      this.platformForm = {
        id: '',
        platformType: '',
        name: '',
        flag: '',
        description: '',
        icon: '',
        color: 'blue',
        enabled: true,
        payType: 'alipay',
        deviceIds: [],
      }
      this.resetPlatformDeviceState()
      this.platformDialogVisible = true
      this.loadPlatformDeviceOptions()
    },

    // ==================================================
    // 选择平台类型
    // ==================================================

    handlePlatformTypeChange(code) {
      const platform = this.platformOptions.find(item => item.code === code)
      if (!platform) {
        return
      }


      // ----------------------------------------------
      // 自动填充
      // ----------------------------------------------
      this.platformForm.name = platform.name
      this.platformForm.flag = platform.code
      this.platformForm.code = ''
      this.platformForm.description = platform.description
      this.platformForm.icon = platform.icon
      this.platformForm.color = platform.color

    },


    // ==================================================
    // 获取平台类型名称
    // ==================================================

    getPlatformOptionName(code) {
      const platform = this.platformOptions.find(item => item.code === code)
      return platform
          ? platform.name
          : code
    },

    // 平台支付类型文案：旧数据或非法值统一按支付宝兜底展示
    getPayTypeLabel(payType) {
      const matched = PAY_TYPE_OPTIONS.find(item => item.value === payType)
      return matched ? matched.label : '支付宝'
    },


    // ==================================================
    // 平台绑定设备：选项 / 回显 / 脏标记
    // ==================================================
    resetPlatformDeviceState() {
      this.platformDeviceOptions = []
      this.platformDeviceLoading = false
      this.deviceSelectionDirty = false
    },

    currentLoginTenantId() {
      let tenantId = ''
      try {
        const auth = useAuthStore()
        tenantId = auth?.tenantId || ''
      } catch (error) {
        console.warn('读取登录租户失败:', error)
      }
      return String(tenantId || localStorage.getItem('tenant_id') || '')
    },

    markDeviceSelectionDirty() {
      this.deviceSelectionDirty = true
    },

    /** 设备全集：数据源为 android_device/list（含离线设备） */
    async loadPlatformDeviceOptions() {
      const tenantId = this.currentLoginTenantId()
      this.platformDeviceLoading = true
      try {
        const res = await androidDeviceList({ tenantId })
        const list = Array.isArray(res?.list) ? res.list
          : (Array.isArray(res?.data?.list) ? res.data.list : (Array.isArray(res) ? res : []))
        this.platformDeviceOptions = list
          .map(item => ({
            deviceId: String(item.deviceId || item.device || ''),
            online: Boolean(item.online),
          }))
          .filter(item => item.deviceId)
      } catch (error) {
        // 已不允许手输设备号，列表拉取失败要明确提示，避免用户以为可以自己填
        console.error('获取可选设备列表失败:', error)
        ElMessage.warning('获取设备列表失败，暂无法选择设备，请稍后重试或检查当前租户配置')
      } finally {
        this.platformDeviceLoading = false
      }
    },

    /** 编辑时回显已绑定设备；读取失败保持「未改动」，避免全量覆盖误清空 */
    async loadBoundPlatformDevices(platformId) {
      if (!platformId) return
      try {
        const res = await platformDeviceList({ platformId })
        const raw = Array.isArray(res?.deviceIds) ? res.deviceIds
          : (Array.isArray(res?.list) ? res.list : (Array.isArray(res) ? res : []))
        const ids = raw
          .map(item => typeof item === 'string' ? item : String(item.deviceId || ''))
          .filter(Boolean)
        // 用户已在异步期间改过选择，则不再覆盖
        if (this.deviceSelectionDirty) return
        this.platformForm.deviceIds = ids
        this.deviceSelectionDirty = false
      } catch (error) {
        console.error('获取平台绑定设备失败:', error)
        ElMessage.warning('读取该平台已绑定设备失败，如需保留原绑定请勿修改「绑定设备」')
      }
    },

    // ==================================================
    // 编辑平台
    // ==================================================
    editPlatform(platform) {
      const option = this.platformOptions.find(item => item.code === platform.flag)
      this.platformDialogTitle = '编辑平台'
      this.platformForm = {
        id: platform.id,
        platformType: platform.code,
        name: platform.name || '',
        flag: platform.flag || '',
        code: platform.code || '',
        description: platform.description || '',
        icon: option?.icon || platform.icon || '',
        color: option?.color || platform.color || 'blue',
        enabled: platform.enabled !== false,
        // 旧平台未配置时按支付宝兜底，与后端默认一致
        payType: PAY_TYPE_VALUES.includes(platform.payType) ? platform.payType : 'alipay',
        deviceIds: [],
      }
      this.resetPlatformDeviceState()
      this.platformDialogVisible = true
      this.loadPlatformDeviceOptions()
      this.loadBoundPlatformDevices(platform.id)
    },

    async savePlatform() {
      const name = this.platformForm.name.trim()
      const description = this.platformForm.description.trim()
      const icon = this.platformForm.icon.trim()

      if (!name) {
        ElMessage.warning('请输入平台名称')
        return
      }

      this.savingPlatform = true

      try {
        let platformId = this.platformForm.id || ''
        // 保存前统一去空白 + 去重，避免同一个 deviceId 被重复提交
        // （后端 uk_tenant_plat_device 唯一键 + deviceIds 真实性校验，手填值会被拒绝）
        const deviceIds = [...new Set(
          (this.platformForm.deviceIds || [])
            .map(id => String(id ?? '').trim())
            .filter(Boolean)
        )]
        // 全量覆盖接口很敏感：只有用户主动改过设备选择才提交
        const needSaveDevices = this.deviceSelectionDirty

        // ==================== 编辑 ====================
        if (this.platformForm.id) {
          await platformSave({
            id: this.platformForm.id,
            sopName: name,
            sopDescription: description,
            sopEnabled: this.platformForm.enabled !== false,
            sopFlag: this.platformForm.flag,
            // 平台支付类型：空值由后端默认支付宝，这里始终带明确值
            payType: this.platformForm.payType || 'alipay',
          })

          ElMessage.success('平台更新成功')

        } else {
          // ==================== 新增 ====================
          // 后端契约：platform/save 成功后 data 返回 { id: <平台id> }（新增、编辑均返回）
          const res = await platformSave({
            sopName: name,
            sopDescription: description,
            sopEnabled: true,
            sopFlag: this.platformForm.flag,
            payType: this.platformForm.payType || 'alipay',
          })
          platformId = res?.id ?? ''
          ElMessage.success(`「${name}」平台添加成功`)
        }

        // 刷新平台列表
        await this.fetchPlatforms()

        this.platformDialogVisible = false

        // 设备绑定单独处理：失败不影响已保存的平台信息
        if (needSaveDevices) {
          if (!platformId) {
            // 防御分支：仅当后端仍是旧版接口、新增未返回 id 时才会走到
            ElMessage.warning('平台已保存，但未获取到平台 ID，请重新打开该平台的编辑弹窗，在「绑定设备」中配置')
          } else {
            try {
              await platformDeviceSave({ platformId, deviceIds })
              ElMessage.success('平台设备绑定已保存')
            } catch (error) {
              console.error('保存平台绑定设备失败:', error)
              ElMessage.error(`平台已保存，但设备绑定失败：${error?.message || '请稍后重试'}`)
            }
          }
        }

      } catch (error) {
        console.error('保存平台失败:', error)
        ElMessage.error(error?.message || '保存平台失败')
      } finally {
        this.savingPlatform = false
      }
    },


    // ==================================================
    // 删除平台
    // ==================================================
    async deletePlatform(platform) {
      const configCount = platform.configs?.length || 0

      let message = `确定要删除平台「${platform.name}」吗？`
      if (configCount > 0) {
        message += `\n\n当前平台下面还有 ${configCount} 个配置，将一并删除。`
      }

      // 第一步：确认弹窗，用户取消直接返回
      try {
        await ElMessageBox.confirm(message, '删除平台', {
          confirmButtonText: '确定删除',
          cancelButtonText: '取消',
          type: 'warning',
          dangerouslyUseHTMLString: false,
        })
      } catch {
        return  // 用户取消，静默返回
      }

      // 第二步：调接口，业务错误要提示
      try {
        await platformDelete(platform.id)
        ElMessage.success('平台已删除')
        await this.fetchPlatforms()
      } catch (error) {
        console.error('删除平台失败:', error)
        ElMessage.warning(error?.message || '删除失败，请先解绑外部货源')
      }
    },


    // ==================================================
    // 进入平台配置
    // ==================================================
    openPlatform(platform) {
      if (platform.enabled === false) {
        ElMessage.warning('该平台已停用')
        return
      }

      this.$router.push({
        name: 'ParameterList',
        params: {
          platform: platform.id,
        },
      })
    },


    // ==================================================
    // 获取平台配置数量
    // ==================================================
    getPlatformConfigCount(platform) {
      return platform.configs?.length || 0
    },


    // ==================================================
    // 获取平台启用配置数量
    // ==================================================
    getPlatformEnabledConfigCount(platform) {
      return (platform.configs || []).filter(
          c => c.enabled !== false
      ).length
    },

  },

  // ==================================================
// 根据平台类型获取展示配置（图标 / 颜色）
// ==================================================
  getPlatformDisplay(platform) {
    const option = this.platformOptions.find(
        item => item.code === platform.flag
    )

    return {
      // 优先用前端定义，其次用后端返回，最后兜底
      icon: option?.icon || platform.icon || platform.name?.slice(0, 1) || 'P',
      color: option?.color || platform.color || 'blue',
    }
  },

}

</script>


<style scoped>

.parameter-page {
  width: 100%;
  padding: 26px 30px 44px;
  /* //max-width: 1440px; */
  margin: 0 auto;
}

/* 下拉项之间的间距 */
.platform-select-dropdown .el-select-dropdown__item {
  height: auto;
  min-height: 52px;          /* 原来约 34px，加到 52px */
  line-height: normal;
  padding: 8px 12px;         /* 上下各留 8px */
  display: flex;
  align-items: center;
  box-sizing: border-box;
}


/* =========================================================
   页面头部
   ========================================================= */

.page-header {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 30px;
  margin-bottom: 28px;
}

.header-left {
  min-width: 0;
}

.eyebrow {
  margin-bottom: 8px;
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 2px;
  color: var(--app-accent);
}

.page-title {
  display: flex;
  align-items: center;
  gap: 14px;
}

.title-icon {
  width: 46px;
  height: 46px;
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 13px;
  background: var(--app-accent-soft);
  color: var(--app-accent);
  font-size: 23px;
}

.title-text {
  min-width: 0;
}

.page-header h1 {
  margin: 0;
  font-size: 30px;
  line-height: 1.25;
  font-weight: 700;
  color: var(--app-text-primary);
}

.page-header p {
  margin: 8px 0 0;
  font-size: 13px;
  color: var(--app-text-muted);
}

.header-actions {
  flex-shrink: 0;
}


/* =========================================================
   Summary
   ========================================================= */

.summary-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 16px;
  margin-bottom: 34px;
}

.summary-card {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  min-height: 92px;
  padding: 18px 20px;
  box-sizing: border-box;
  background: var(--app-bg-elevated);
  border: 1px solid var(--app-border);
  border-radius: 14px;
  box-shadow:
      0 4px 18px rgba(20, 30, 50, .035);
}

.summary-icon {
  width: 42px;
  height: 42px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-right: 14px;
  border-radius: 11px;
  font-size: 19px;
}

.summary-icon.blue {
  color: var(--app-accent);
  background: var(--app-accent-soft);
}

.summary-icon.green {
  color: #22a06b;
  background: #edf9f3;
}

.summary-icon.orange {
  color: #e99b35;
  background: #fff7e9;
}

/* =========================================================
   网易实时商品中心
   ========================================================= */

.summary-icon.purple {
  color: var(--app-accent-strong);
  background: var(--app-accent-soft);
}

/* 网易商品入口独占一行 */
.netease-goods-card {
  /* //grid-column: 1 / -1; */
  min-height: 88px;
  border: 1px solid var(--app-accent-border);
  background: linear-gradient(
      110deg,
      var(--app-bg-elevated) 0%,
      var(--app-accent-soft) 100%
  );
}

.netease-goods-card:hover {
  border-color: var(--app-accent);
  box-shadow: 0 12px 32px rgba(154, 107, 10, .12);
}

.netease-goods-card:hover .summary-arrow {
  color: var(--app-accent-strong);
}

.summary-icon.douyin { color: #0f766e; background: #e7f8f4; }
.douyin-master-card { border-color: #d8f2ec; background: linear-gradient(110deg,var(--app-bg-elevated),#f3fcfa); }
.douyin-master-card:hover { border-color: #83d8c7; box-shadow: 0 12px 32px rgba(15,118,110,.10); }
.douyin-master-card:hover .summary-arrow { color: #0f766e; }

/* Nordcurrent 商品中心入口：浅色走琥珀、暗黑走金色，与网易商品入口同一视觉层级 */
.summary-icon.amber { color: #e99b35; background: #fff7e9; }
.nordcurrent-goods-card { border-color: var(--app-accent-border); background: linear-gradient(110deg,var(--app-bg-elevated),var(--app-accent-soft)); }
.nordcurrent-goods-card:hover { border-color: var(--app-accent); box-shadow: 0 12px 32px rgba(154,107,10,.12); }
.nordcurrent-goods-card:hover .summary-arrow { color: var(--app-accent-strong); }

.summary-label {
  margin-bottom: 5px;
  font-size: 12px;
  color: #9299a3;
}

.summary-value {
  font-size: 24px;
  line-height: 1;
  font-weight: 650;
  color: var(--app-text-primary);
}

/* =========================================================
   可点击的功能入口卡
   ========================================================= */

.summary-card-link {
  cursor: pointer;
  transition:
      transform .2s ease,
      box-shadow .2s ease,
      border-color .2s ease;
}

.summary-card-link:hover {
  transform: translateY(-2px);
  border-color: #ffd9a8;
  box-shadow: 0 12px 32px rgba(233, 155, 53, .14);
}

.summary-desc {
  margin-top: 4px;
  font-size: 11px;
  color: var(--app-text-muted);
}

.summary-arrow {
  margin-left: auto;
  color: var(--app-text-muted);
  font-size: 14px;
  transition: transform .2s ease, color .2s ease;
}

.summary-card-link:hover .summary-arrow {
  color: #e99b35;
  transform: translateX(3px);
}


/* =========================================================
   Section
   ========================================================= */

.platform-section {
  margin-bottom: 30px;
}

.section-title {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  margin-bottom: 18px;
}

.section-title h2 {
  margin: 0;
  font-size: 17px;
  font-weight: 650;
  color: var(--app-text-primary);
}

.section-title p {
  margin: 5px 0 0;
  font-size: 12px;
  color: var(--app-text-muted);
}

.section-tools {
  display: flex;
  align-items: center;
  gap: 12px;
}

.platform-search {
  width: 220px;
}

.platform-search :deep(.el-input__wrapper) {
  border-radius: 10px;
}

.platform-count {
  flex: 0 0 auto;
  font-size: 12px;
  color: var(--app-text-muted);
}


/* =========================================================
   Platform Grid
   ========================================================= */

.platform-grid {
  display: grid;
  grid-template-columns:
      repeat(5, minmax(0, 1fr));
  gap: 18px;
}

/* =========================================================
   卡片 / 表格切换
   ========================================================= */

.platform-view-switch :deep(.el-button) {
  height: 32px;
  padding: 0 12px;
  font-size: 12px;
}

/* =========================================================
   Platform Table（表格视图）
   ========================================================= */

.platform-table-wrap {
  overflow: hidden;
  padding: 8px 10px 10px;
  background: var(--app-bg-elevated);
  border: 1px solid var(--app-border);
  border-radius: 16px;
  box-shadow: 0 6px 24px rgba(20, 30, 50, .20);
}

.platform-table {
  width: 100%;
  /* 行底色与固定列底色统一为 --app-bg-elevated：
     Element Plus 深色主题的行底色默认取 --el-bg-color(#141414)，
     而固定列被全局规则强制刷成 --app-bg-elevated(#1e1f23)，
     两者不同会让右侧固定列看起来是一条更亮的色带。 */
  --el-table-tr-bg-color: var(--app-bg-elevated);
}

.platform-table-name {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.platform-table-icon {
  flex: none;
  width: 32px;
  height: 32px;
  border-radius: 10px;
  font-size: 15px;
}

.platform-table-name-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.platform-table-name-copy strong {
  overflow: hidden;
  font-size: 13px;
  line-height: 1.35;
  color: var(--app-text-primary);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.platform-table-name-copy span {
  overflow: hidden;
  font-size: 12px;
  line-height: 1.3;
  color: var(--app-text-muted);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.platform-table-id {
  font-size: 12px;
  color: var(--app-text-secondary);
}

.platform-table-status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--app-text-muted);
}

.platform-table-status::before {
  content: '';
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--app-text-muted);
}

.platform-table-status.enabled {
  color: var(--app-accent);
}

.platform-table-status.enabled::before {
  background: var(--app-accent);
}

.platform-table-auth {
  font-size: 12px;
  color: var(--app-text-secondary);
}

.platform-table-actions {
  display: flex;
  flex-wrap: nowrap;
  gap: 2px;
  align-items: center;
  justify-content: center;
}

/* 操作列里是 4 个 link 按钮，压掉默认外边距和内边距，避免在 240px 内被裁 */
.platform-table-actions :deep(.el-button) {
  margin-left: 0;
  padding: 0 6px;
  font-size: 12px;
}

/* =========================================================
   平台列表加载骨架
   ========================================================= */
.platform-grid-skeleton {
  pointer-events: none;
}

.skeleton-card {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 18px;
  min-height: 340px;
  box-sizing: border-box;
}

.skeleton-row {
  display: flex;
  align-items: center;
  gap: 12px;
}

.skeleton-stat-row {
  justify-content: space-between;
}

.skeleton-lines {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.skeleton-block {
  border-radius: 8px;
  /* 显式给两套中性色，避免依赖 color-mix（Electron 23 内核不支持） */
  background-color: rgba(120, 132, 152, .20);
  /* 扫光只做一层渐变叠加，不依赖额外元素 */
  background-image: linear-gradient(
      100deg,
      transparent 20%,
      rgba(255, 255, 255, .55) 50%,
      transparent 80%
  );
  background-size: 220% 100%;
  background-repeat: no-repeat;
  animation: skeleton-sweep 1.4s ease-in-out infinite;
}

html.dark .skeleton-block {
  background-color: rgba(255, 255, 255, .10);
  background-image: linear-gradient(
      100deg,
      transparent 20%,
      rgba(255, 255, 255, .12) 50%,
      transparent 80%
  );
}

.skeleton-icon {
  width: 48px;
  height: 48px;
  border-radius: 14px;
  flex: none;
}

.skeleton-line {
  height: 13px;
}

.skeleton-w-name { width: 82px; height: 16px; }
.skeleton-w-id { width: 48px; height: 10px; }
.skeleton-w-desc { width: 96px; height: 10px; }
.skeleton-w-stat { width: 52px; }

.skeleton-entry {
  height: 44px;
}

.skeleton-divider {
  height: 1px;
  background: var(--app-border);
  opacity: .55;
}

.skeleton-divider-v {
  width: 1px;
  height: 22px;
  opacity: .55;
}

@keyframes skeleton-sweep {
  0% { background-position: 140% 0; }
  100% { background-position: -40% 0; }
}

@media (prefers-reduced-motion: reduce) {
  .skeleton-block { animation: none; }
}


/* =========================================================
   Platform Card
   ========================================================= */

.platform-card {
  overflow: hidden;
  background: var(--app-bg-elevated);
  border: 1px solid var(--app-border);
  border-radius: 16px;
  box-shadow:
      0 6px 24px rgba(20, 30, 50, .20);
  transition:
      transform .2s ease,
      box-shadow .2s ease;
}

.platform-card:hover {
  transform: translateY(-2px);
  box-shadow:
      0 10px 30px rgba(20, 30, 50, .50);
}

.platform-top {
  display: flex;
  align-items: center;
  padding: 22px 22px 14px;
}


/* =========================================================
   Platform Icon
   ========================================================= */

.platform-icon-wrap {
  position: relative;
  flex-shrink: 0;
  cursor: pointer;
}

.platform-icon {
  width: 54px;
  height: 54px;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  border-radius: 15px;
  font-size: 22px;
  font-weight: 700;
  white-space: nowrap;
  transition:
      transform .2s ease,
      filter .2s ease;
}

.platform-icon-compact {
  font-size: 12px;
  letter-spacing: -.3px;
}

.platform-icon-wrap:hover .platform-icon {
  transform: scale(1.04);
  filter: brightness(.97);
}

.platform-icon-blue {
  color: var(--app-accent);
  background: var(--app-accent-soft);
}

.platform-icon-orange {
  color: #e99325;
  background: #fff3df;
}

.platform-icon-purple {
  color: var(--app-accent-strong);
  background: var(--app-accent-soft);
}

.platform-icon-green {
  color: #16a36a;
  background: #eaf9f2;
}

.platform-icon-red {
  color: #ef5d67;
  background: #fff0f1;
}

.edit-icon {
  position: absolute;
  right: -5px;
  bottom: -5px;
  width: 20px;
  height: 20px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  color: #fff;
  background: var(--app-accent);
  border: 2px solid #fff;
  font-size: 10px;
  opacity: 0;
  transform: scale(.8);
  transition:
      opacity .2s ease,
      transform .2s ease;
}

.platform-icon-wrap:hover .edit-icon {
  opacity: 1;
  transform: scale(1);
}


/* =========================================================
   Platform Basic
   ========================================================= */

.platform-basic {
  min-width: 0;
  margin-left: 15px;
}

.platform-name-row {
  display: flex;
  align-items: center;
  gap: 9px;
}

.platform-name-row h2 {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  margin: 0;
  font-size: 15px;
  font-weight: 650;
  line-height: 1.4;
  color: var(--app-text-primary);
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 卡片元信息行：平台 ID 与支付类型同行，标题行只留名称和状态 */
.platform-meta-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 6px;
}

.platform-meta-row .platform-code {
  margin-top: 0;
}

/* 支付类型单选：三个选项等宽，避免「支付宝」比「微信/网页」宽导致视觉不齐 */
.pay-type-radio :deep(.el-radio-button__inner) {
  min-width: 72px;
}

.platform-status {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex-shrink: 0;
  padding: 3px 7px;
  border-radius: 20px;
  font-size: 10px;
  color: var(--app-text-muted);
  background: var(--app-bg-subtle);
}

.platform-status.enabled {
  color: #22a06b;
  background: #edf9f3;
}

/* 支付类型标签：卡片头部与表格共用；仅展示平台当前支付类型 */
.platform-paytype {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  padding: 3px 7px;
  border-radius: 20px;
  font-size: 10px;
  color: var(--app-accent-strong);
  background: var(--app-accent-soft);
}

.status-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: currentColor;
}

.platform-code {
  margin-top: 6px;
  font-family:
      ui-monospace,
      SFMono-Regular,
      Menlo,
      Monaco,
      Consolas,
      monospace;
  font-size: 11px;
  color: var(--app-text-muted);
}


/* =========================================================
   Description
   ========================================================= */

.platform-description {
  min-height: 20px;
  padding:
      0 22px 17px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--app-text-muted);
}


/* =========================================================
   Stats
   ========================================================= */

.platform-stats {
  display: flex;
  align-items: center;
  margin: 0 22px;
  padding: 13px 0;
  border-top: 1px solid var(--app-border);
  border-bottom: 1px solid var(--app-border);
}

.stat-item {
  display: flex;
  align-items: center;
  gap: 9px;
  flex: 1;
}

.stat-label {
  font-size: 11px;
  color: var(--app-text-muted);
}

.stat-value {
  font-size: 14px;
  font-weight: 600;
  color: var(--app-text-primary);
}

.stat-divider {
  width: 1px;
  height: 16px;
  margin: 0 18px;
  background: #eceef1;
}


/* =========================================================
   Footer
   ========================================================= */

.platform-footer {
  padding: 7px 10px 10px;
}

.footer-actions {
  display: flex;
  align-items: stretch;
  flex-direction: column;
  gap: 3px;
}

.config-entry,
.config-entry-auth {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 11px 12px;
  border-radius: 10px;
  cursor: pointer;
  transition:
      background .2s ease;
}

.config-entry:hover {
  background: var(--app-bg-subtle);
}

.config-entry-left {
  display: flex;
  align-items: center;
  min-width: 0;
}

.config-entry-icon {
  width: 32px;
  height: 32px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-right: 10px;
  border-radius: 8px;
  color: var(--app-accent);
  background: var(--app-accent-soft);
  font-size: 14px;
}

.config-entry-title {
  font-size: 14px;
  font-weight: 550;
  color: var(--app-text-primary);
}

.config-entry-desc {
  margin-top: 3px;
  font-size: 12px;
  color: var(--app-text-muted);
}

.config-arrow {
  flex-shrink: 0;
  color: var(--app-text-muted);
  font-size: 14px;
  transition:
      transform .2s ease,
      color .2s ease;
}

.config-entry:hover .config-arrow {
  color: var(--app-accent);
  transform: translateX(3px);
}

.delete-platform-button {
  align-self: flex-end;
  flex-shrink: 0;
  margin-right: 4px;
  padding: 8px 7px;
  font-size: 11px;
}

.product-auth-summary {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 14px;
  padding: 12px 14px;
  background: var(--app-bg-subtle);
  border: 1px solid var(--app-border-light);
  border-radius: 12px;
}

.product-auth-summary .platform-icon {
  width: 44px;
  height: 44px;
  flex: 0 0 44px;
  border-radius: 12px;
  font-size: 19px;
}

.product-auth-summary .platform-icon-compact {
  font-size: 12px;
}

.product-auth-summary-copy {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}

.product-auth-summary-copy strong,
.product-auth-summary-copy span {
  display: block;
}

.product-auth-summary-copy strong {
  color: var(--app-text-primary);
  font-size: 14px;
}

.product-auth-summary-copy span {
  margin-top: 4px;
  color: var(--app-text-secondary);
  font-size: 12px;
}

.product-auth-summary .el-tag {
  flex-shrink: 0;
  border-radius: 999px;
}

.product-auth-flow {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
  margin: 0 0 14px;
  padding: 14px 14px 12px;
  background: var(--app-bg-subtle);
  border: 1px solid var(--app-border-light);
  border-radius: 12px;
}

/* 每段自带一条从圆心向右延伸的细线，被下一颗圆点盖住，天然对齐 */
.product-auth-step {
  display: flex;
  position: relative;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  min-width: 0;
  color: var(--app-text-muted);
}

.product-auth-step:not(:last-child)::after {
  position: absolute;
  top: 10px;
  left: 50%;
  width: 100%;
  height: 1px;
  background: var(--app-border);
  content: '';
}

.product-auth-step > span {
  display: grid;
  position: relative;
  z-index: 1;
  width: 22px;
  height: 22px;
  flex: 0 0 22px;
  place-items: center;
  border: 2px solid var(--app-bg-subtle);
  border-radius: 50%;
  color: var(--app-text-muted);
  background: var(--app-bg-hover);
  font-size: 11px;
  font-weight: 700;
}

.product-auth-step strong {
  color: inherit;
  font-size: 12px;
  font-weight: 550;
  white-space: nowrap;
}

.product-auth-step.is-current {
  color: var(--app-text-primary);
}

.product-auth-step.is-current > span {
  border-color: var(--app-accent-soft);
  color: var(--app-accent-contrast);
  background: var(--app-accent);
  box-shadow: 0 0 0 4px var(--app-accent-soft);
}

.product-auth-step.is-current strong {
  font-weight: 650;
}

.product-auth-step.is-done {
  color: var(--app-text-secondary);
}

.product-auth-step.is-done > span {
  color: #22a06b;
  background: #edf9f3;
}

.product-auth-step.is-done:not(:last-child)::after {
  background: var(--app-accent);
}

.product-auth-state {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 16px;
  padding: 12px 14px;
  background: var(--app-bg-subtle);
  border: 1px solid var(--app-border-light);
  border-radius: 12px;
}

.product-auth-state-copy {
  min-width: 0;
}

.product-auth-state-copy span {
  display: block;
}

.product-auth-state-copy .product-auth-state-label {
  margin-bottom: 5px;
  color: var(--app-text-muted);
  font-size: 11px;
  letter-spacing: .2px;
}

.product-auth-state-copy > span:not(.product-auth-state-label) {
  color: var(--app-text-primary);
  font-size: 13px;
  font-weight: 600;
  overflow-wrap: anywhere;
}

.product-auth-state .el-button {
  flex-shrink: 0;
}

.product-auth-form :deep(.el-form-item) {
  margin-bottom: 12px;
}

.product-auth-form :deep(.el-form-item__label) {
  color: var(--app-text-primary);
  font-weight: 600;
}

.product-auth-form .form-tip {
  margin-top: 4px;
  line-height: 1.6;
  overflow-wrap: anywhere;
}

.product-auth-privacy {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 12px;
  padding: 9px 12px;
  color: var(--app-text-secondary);
  background: var(--app-accent-soft);
  border: 1px solid var(--app-border-light);
  border-radius: 10px;
  font-size: 12px;
  line-height: 1.5;
}

.product-auth-privacy-mark {
  display: inline-grid;
  width: 17px;
  height: 17px;
  flex: 0 0 17px;
  place-items: center;
  border: 1px solid var(--app-accent);
  border-radius: 50%;
  color: var(--app-accent-strong);
  background: var(--app-bg-elevated);
  font-size: 10px;
  font-weight: 700;
}

.product-auth-dialog :deep(.el-dialog__body) {
  padding-top: 20px;
}

.product-auth-dialog :deep(.el-dialog__footer) {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.product-auth-dialog :deep(.el-dialog__footer .el-button + .el-button) {
  margin-left: 0;
}

:deep(.product-auth-dialog .el-dialog__footer .el-button--primary) {
  min-width: 148px;
  height: 36px !important;
  border: 0 !important;
  border-radius: 10px !important;
  background: linear-gradient(135deg, var(--app-accent), var(--app-accent-strong)) !important;
  color: var(--app-accent-contrast) !important;
  font-weight: 600;
  box-shadow: 0 4px 12px rgba(230, 126, 34, .22);
}

:deep(.product-auth-dialog .el-dialog__footer .el-button--primary:hover) {
  filter: brightness(1.06);
}

.product-cookie-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  margin-bottom: 14px;
  padding: 12px 14px;
  background: var(--app-bg-subtle);
  border: 1px solid var(--app-border-light);
  border-radius: 12px;
}

.product-cookie-summary {
  display: flex;
  align-items: center;
  gap: 16px;
  min-width: 0;
}

.product-cookie-count {
  display: flex;
  align-items: baseline;
  gap: 6px;
  padding-right: 16px;
  border-right: 1px solid var(--app-border);
}

.product-cookie-count strong {
  color: var(--app-accent-strong);
  font-size: 22px;
  font-weight: 700;
  line-height: 1;
}

.product-cookie-count span {
  color: var(--app-text-secondary);
  font-size: 12px;
}

.product-cookie-summary-copy {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.product-cookie-summary-copy strong {
  color: var(--app-text-secondary);
  font-size: 11px;
  font-weight: 500;
}

.product-cookie-summary-copy span {
  color: var(--app-text-primary);
  font-size: 12px;
  overflow-wrap: anywhere;
}

.product-cookie-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.product-cookie-search {
  width: 208px;
}

.product-cookie-actions .el-button + .el-button {
  margin-left: 0;
}

.product-cookie-actions :deep(.el-button--primary) {
  height: 32px !important;
  border: 0 !important;
  border-radius: 9px !important;
  background: linear-gradient(135deg, var(--app-accent), var(--app-accent-strong)) !important;
  color: var(--app-accent-contrast) !important;
  font-weight: 600;
  box-shadow: 0 3px 10px rgba(230, 126, 34, .18);
}

.product-cookie-actions :deep(.el-button--primary:hover) {
  filter: brightness(1.06);
}

.product-cookie-table-wrap {
  overflow: hidden;
  border: 1px solid var(--app-border-light);
  border-radius: 12px;
}

.product-cookie-table {
  --el-table-border-color: var(--app-border-light);
  --el-table-header-bg-color: var(--app-bg-subtle);
  --el-table-header-text-color: var(--app-text-secondary);
  --el-table-text-color: var(--app-text-regular);
  --el-table-row-hover-bg-color: var(--app-bg-hover);
  --el-table-striped-bg-color: var(--app-bg-subtle);
}

.product-cookie-table :deep(th.el-table__cell) {
  height: 36px;
  padding: 0;
  background: var(--app-bg-subtle);
  color: var(--app-text-secondary);
  font-size: 12px;
  font-weight: 600;
}

.product-cookie-table :deep(td.el-table__cell) {
  padding: 5px 0;
}

.product-cookie-table :deep(.cell) {
  padding: 0 12px;
}

.cookie-key,
.cookie-value {
  display: block;
  overflow: hidden;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cookie-key {
  color: var(--app-text-primary);
  font-weight: 600;
}

.cookie-value {
  color: var(--app-text-secondary);
}

.cookie-copy-btn {
  padding: 4px 6px;
  font-size: 12px;
}

@media (max-width: 520px) {
  .product-auth-flow {
    gap: 2px;
    padding: 12px 8px 10px;
  }

  .product-auth-step strong {
    font-size: 11px;
  }

  .product-auth-summary {
    flex-wrap: wrap;
  }

  .product-cookie-toolbar {
    align-items: stretch;
    flex-direction: column;
  }

  .product-cookie-actions,
  .product-cookie-search {
    width: 100%;
  }

  .product-cookie-search {
    flex: 1 1 auto;
  }
}


/* =========================================================
   Empty
   ========================================================= */

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 300px;
  padding: 30px;
  box-sizing: border-box;
  background: var(--app-bg-elevated);
  border:
      1px dashed var(--app-border);
  border-radius: 16px;
}

.empty-icon {
  width: 58px;
  height: 58px;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 15px;
  border-radius: 16px;
  color: var(--app-text-muted);
  background: var(--app-bg-subtle);
  font-size: 24px;
}

.empty-state h3 {
  margin: 0;
  font-size: 15px;
  color: var(--app-text-primary);
}

.empty-state p {
  margin: 7px 0 18px;
  font-size: 12px;
  color: var(--app-text-muted);
}


/* =========================================================
   Dialog
   ========================================================= */

.dialog-description {
  margin-bottom: 20px;
  font-size: 12px;
  color: var(--app-text-muted);
}


/* =========================================================
   平台选择
   ========================================================= */

.platform-option {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 40px;
  padding: 4px 0;
  box-sizing: border-box;
}

/* 文字块：名称 + 编码纵向排列并垂直居中 */
.platform-option > div:last-child {
  display: flex;
  flex-direction: column;
  justify-content: center;
  min-width: 0;
  flex: 1;
}

.platform-option-icon {
  width: 30px;
  height: 30px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 700;
  align-self: center;   /* 加这行 */
}

.platform-option-icon.platform-icon-compact {
  overflow: hidden;
  font-size: 7px;
  letter-spacing: -.2px;
  white-space: nowrap;
}

.platform-option-name {
  font-size: 13px;
  line-height: 18px;   /* 加这行 */
  color: var(--app-text-primary);
}

.platform-option-code {
  margin-top: 2px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 10px;
  line-height: 14px;   /* 加这行 */
  color: var(--app-text-muted);
}

:deep(.el-select-dropdown__item) {
  height: auto;
  min-height: 46px;
  line-height: normal;
  padding-top: 6px;
  padding-bottom: 6px;
  display: flex;
  align-items: center;
}


/* =========================================================
   已选择的平台
   ========================================================= */

.selected-platform {
  display: flex;
  align-items: center;
  width: 100%;
  padding: 11px 12px;
  box-sizing: border-box;
  border: 1px solid var(--app-border);
  border-radius: 10px;
  background: var(--app-bg-subtle);
}

.selected-platform-icon {
  width: 38px;
  height: 38px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-right: 11px;
  border-radius: 10px;
  font-size: 16px;
  font-weight: 700;
}

.selected-platform-icon.platform-icon-compact,
.preview-platform-icon.platform-icon-compact {
  overflow: hidden;
  font-size: 9px;
  letter-spacing: -.3px;
  white-space: nowrap;
}

.selected-platform-name {
  font-size: 13px;
  font-weight: 600;
  color: var(--app-text-primary);
}

.selected-platform-code {
  margin-top: 3px;
  font-family:
      ui-monospace,
      SFMono-Regular,
      Menlo,
      Monaco,
      Consolas,
      monospace;
  font-size: 10px;
  color: var(--app-text-muted);
}


/* =========================================================
   Icon
   ========================================================= */

.icon-input-row {
  display: flex;
  align-items: center;
  gap: 12px;
}

.preview-platform-icon {
  width: 38px;
  height: 38px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 10px;
  font-size: 16px;
  font-weight: 700;
}

.switch-row {
  display: flex;
  align-items: center;
}

.form-tip {
  margin-top: 6px;
  font-size: 11px;
  line-height: 1.5;
  color: #a2a8b0;
}

.platform-icon-pink {
  color: #ec4899;
  background: #fdf2f8;
}


/* =========================================================
   Responsive
   ========================================================= */

@media (max-width: 900px) {

  .summary-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .platform-grid {
    grid-template-columns:
        1fr;
  }

}


@media (max-width: 700px) {

  .page-header {
    align-items: flex-start;
    flex-direction: column;
    gap: 18px;
  }

  .page-header h1 {
    font-size: 25px;
  }

  .header-actions {
    width: 100%;
  }

  .header-actions .el-button {
    width: 100%;
  }

  .summary-grid {
    grid-template-columns:
        1fr;
    gap: 10px;
    margin-bottom: 25px;
  }

  .summary-card {
    min-height: 76px;
  }

  .platform-top {
    padding: 18px 18px 12px;
  }

  .platform-description {
    padding:
        0 18px 15px;
  }

  .platform-stats {
    margin:
        0 18px;
  }

  .platform-footer {
    padding:
        7px 8px 8px;
  }

  .section-title {
    flex-wrap: wrap;
    align-items: flex-start;
    gap: 12px;
  }

  .section-tools {
    width: 100%;
    flex-wrap: wrap;
  }

  .platform-search {
    flex: 1 1 180px;
    width: auto;
  }

  .platform-count {
    margin-top: 3px;
  }

  .footer-actions {
    align-items: stretch;
    flex-direction: column;
  }

  .delete-platform-button {
    justify-content: center;
    width: 100%;
    margin: 0;
  }

}


@media (max-width: 420px) {

  .platform-name-row {
    align-items: flex-start;
    flex-direction: column;
    gap: 5px;
  }

  .stat-item {
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
  }

  .stat-divider {
    margin: 0 12px;
  }

}

</style>

<!-- 深色主题覆盖（非 scoped）：工具入口卡去掉浅色渐变、统一深灰底，图标改半透明彩色；浅色模式保持原样 -->
<style>
html.dark .netease-goods-card,
html.dark .douyin-master-card,
html.dark .nordcurrent-goods-card {
  background: var(--app-bg-elevated) !important;
  border-color: var(--app-border) !important;
}

html.dark .summary-icon.blue { background: var(--app-accent-soft) !important; color: var(--app-accent-strong); }
html.dark .summary-icon.green { background: rgba(34, 160, 107, 0.16) !important; color: #34d399; }
html.dark .summary-icon.orange { background: rgba(233, 155, 53, 0.16) !important; color: #fbbf24; }
html.dark .summary-icon.purple { background: rgba(139, 92, 246, 0.16) !important; color: #a78bfa; }
html.dark .summary-icon.amber { background: rgba(233, 155, 53, 0.16) !important; color: #fbbf24; }
html.dark .summary-icon.douyin { background: rgba(15, 118, 110, 0.16) !important; color: #2dd4bf; }

html.dark .platform-icon-orange { background: rgba(233, 154, 37, 0.14); }
html.dark .platform-icon-purple { background: rgba(139, 92, 246, 0.14); }
html.dark .platform-icon-green { background: rgba(34, 160, 107, 0.14); }
html.dark .platform-icon-red { background: rgba(239, 93, 103, 0.14); }

/* Cookie 明细弹窗被 teleport 到 body，el-dialog 根节点不带组件作用域属性，壳层样式必须全局写 */
.product-cookie-dialog-shell .el-dialog__header {
  margin-right: 0;
  padding: 17px 22px 14px !important;
  border-bottom: 1px solid var(--app-border-light);
}

.product-cookie-dialog-shell .el-dialog__title {
  color: var(--app-text-primary);
  font-size: 15px;
  font-weight: 650;
}

.product-cookie-dialog-shell .el-dialog__headerbtn {
  top: 15px;
  right: 18px;
}

.product-cookie-dialog-shell .el-dialog__body {
  padding: 18px 22px 4px !important;
}

.product-cookie-dialog-shell .el-dialog__footer {
  padding: 12px 22px 18px !important;
  border-top: 1px solid var(--app-border-light);
}

/* 深色下全局把 primary 文字设成近黑（给实心金按钮用），文字型复制按钮需改回金色 */
html.dark .product-cookie-dialog-shell .cookie-copy-btn.el-button--primary.is-text {
  color: var(--app-accent-strong);
}

html.dark .product-cookie-dialog-shell .cookie-copy-btn.el-button--primary.is-text:hover {
  color: var(--app-accent);
  background: var(--app-accent-soft);
}
</style>