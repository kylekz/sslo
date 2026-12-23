# Server API

Calls the 3.12.4 client can make, recovered from `libil2cpp.so`. The callback type shows what each response is parsed into.

## Account

- `ApplyAccessToken(Action<Client.NetworkHandler> callback)`
- `DeleteAppleTokenData(long userObjectID, string accessToken, string authorizationCode, Action<Client.NetworkHandler> callback)`
- `buyProfileImage(Action<Client.NetworkHandler> callback, int code)`
- `changeADID(Action<Client.NetworkHandler> callback, string value, int platform)`
- `changeAuthentication(Action<Client.NetworkHandler, List<RecentProvide>> callback, long authObjectId, string curAuthAccessToken, AuthProvider authProvider, string newAuthUserID, string newAuthAccessToken, Channel newChannel)`
- `changeLanguage(Action<Client.NetworkHandler> callback, short language)`
- `changeLobbyBgList(Action<Client.NetworkHandler> callback, int newBgCode, bool equip)`
- `changeMyInfo(Action<Client.NetworkHandler> callback, PlayerInfoCategory category, long numberValue, string strValue)`
- `changeMyLobbyBg(Action<Client.NetworkHandler> callback, short code)`
- `changeMyMember(Action<Client.NetworkHandler> callback, int memberCode, bool isProfileSetting)`
- `changeNickname(Action<Client.NetworkHandler> callback, string nickname)`
- `changeProfileImage(Action<Client.NetworkHandler> callback, int profileCode)`
- `checkAppleID(Action<Client.NetworkHandler, string, string> callback, string authoricationCode)`
- `checkDalcomSSOReward(Action<Client.NetworkHandler, CheckDalcomSSORewardEntity> callback, string dalcomid_token)`
- `checkQRCodeCouponUseAndProvide(Action<Client.NetworkHandler> callback, string couponCode)`
- `checkSNS(Action<Client.NetworkHandler, bool> callback, string idToken, int snsChannel)`
- `connectSNS(Action<Client.NetworkHandler> callback, string idToken, int snsChannel)`
- `conversion(Action<Client.NetworkHandler> callback, string idToken)`
- `createAccount(Action<Client.NetworkHandler> callback, AuthProvider authProvider, string authProviderUserID, string authProviderAccessToken, string nickname, short languageCode, Channel channel, bool isIgnoreAssetUpdate)`
- `createAuthentication(Action<Client.NetworkHandler, Authentication> callback)`
- `createSNSAccount(Action<Client.NetworkHandler> callback, AuthProvider authProvider, string authProviderUserID, string authProviderAccessToken, int snsChannel, string idToken, string nickname, short languageCode, Channel deviceType, bool isIgnoreAssetUpdate)`
- `disconnectDalcomSSO(Action<Client.NetworkHandler, DisconnectResponse> callback, string idToken)`
- `disconnectSNSBegin(Action<Client.NetworkHandler, DisconnectResponse> callback)`
- `disconnectSNSConfirm(Action<Client.NetworkHandler> callback)`
- `getBuyProfileImage(Action<Client.NetworkHandler, List<int>> callback)`
- `getMyInfo(Action<Client.NetworkHandler, PlayerInfo> callback, long targetUserObjectID)`
- `getMyLobbyBgList(Action<Client.NetworkHandler> callback)`
- `getStatistics(Action<Client.NetworkHandler, List<StatisticsInfo>> callback, long targetUserObjectID)`
- `getUserData(Action<Client.NetworkHandler, Player> callback)`
- `getUserData(Action<Client.NetworkHandler> callback, long searchUserObjectID)`
- `getUserDataWithNickname(Action<Client.NetworkHandler, User> callback, string nickname)`
- `getUserMusicContentsStatus(Action<Client.NetworkHandler, List<MusicContentInfo>> callback)`
- `isValidNickname(Action<Client.NetworkHandler> callback, string nickname)`
- `leave(Action<Client.NetworkHandler> callback, AuthProvider authProvider, string authProviderUserID, string currentAuthProviderAccessToken)`
- `login(Action<Client.NetworkHandler, Player, DateTime, Nullable<long>, int, int> callback, AuthProvider authProvider, string authProviderUserID, string authProviderAccessToken, string versionString, Channel channel, bool immediately, bool isUpdateAccessToken, bool isIgnoreAssetUpdate)`
- `loginResult(Client.NetworkHandler handle, Action<Client.NetworkHandler, Player, DateTime, Nullable<long>, int, int> callback)`
- `loginSNS(Action<Client.NetworkHandler, Player, DateTime, Nullable<long>, int, int> callback, string idToken, string versionString, Channel device, int snsChannel)`
- `refreshAccessToken(Action<Client.NetworkHandler> callback)`
- `requestReward(Action<Client.NetworkHandler> callback, string type)`
- `searchUser(Action<Client.NetworkHandler, List<SearchUserInfo>> callback, string nickname)`
- `setStatistics(Action<Client.NetworkHandler> callback, StatisticsInfoType type, string target, int value)`
- `unlockUserMusicContents(Action<Client.NetworkHandler, MusicContentInfo> callback, short contentsCode, short type)`

## Arena

- `enterArena(Action<Client.NetworkHandler, List<RecentProvide>> callback, short code)`
- `getArenaData(Action<Client.NetworkHandler, ArenaBasicInfo> callback)`
- `getArenaReward(Action<Client.NetworkHandler, ArenaLeagueReward> callback)`
- `getDailyMic(Action<Client.NetworkHandler, DailyMic> callback)`
- `getRank(Action<Client.NetworkHandler, ArenaWeeklyInfo> callback)`

## Attendance

- `checkAttendance(Action<Client.NetworkHandler, List<RecentProvide>> callback)`
- `checkEventAttendanceInfo(Action<Client.NetworkHandler> callback, List<short> attendanceGroup)`
- `comebackAttendanceGetAndTake(Action<Client.NetworkHandler, ComebackStatus, List<RecentProvide>> callback)`
- `getAttendanceInfo(Action<Client.NetworkHandler, AttendanceInfo> callback)`
- `getEventAttendanceInfo(Action<Client.NetworkHandler, NewAndComebackStatus> callback, int attendanceType, Nullable<int> attendanceGroup)`
- `getNewAndComebackAttendanceInfo(Action<Client.NetworkHandler, List<NewAndComebackStatus>> callback, int attendanceType, List<short> attendanceGroup)`
- `getPlayTimeAttendanceInfo(Action<Client.NetworkHandler, PlaytimeAttendance> callback, short playtimeAttendanceCode)`
- `newAndComebackAttendance(Action<Client.NetworkHandler, List<RecentProvide>> callback, int attendanceType, Nullable<int> attendanceGroup, int index)`
- `playtimeAttendance(Action<Client.NetworkHandler, List<RecentProvide>> callback, short playtimeAttendanceCode, short rewardNumber)`

## CardBook

- `getFavoriteGroup(Action<Client.NetworkHandler, List<int>> callback)`
- `getList(Action<Client.NetworkHandler, CardBookInfo> callback, long targetUserObjectID)`
- `getReward(Action<Client.NetworkHandler, List<RecentProvide>> callback, long achievementCode, short achievementType)`
- `regist(Action<Client.NetworkHandler, List<CardBookThemePointData>> callback, string cardObjectIDList)`
- `setFavoriteGroup(Action<Client.NetworkHandler> callback, List<int> groupCodeList)`

## CardInventory

- `changeTheme(Action<Client.NetworkHandler, Card> callback, long cardObjectID)`
- `equip(Action<Client.NetworkHandler> callback, long cardObjectID)`
- `getCardList(Action<Client.NetworkHandler> callback)`
- `intensify(Action<Client.NetworkHandler, CardIntensify> callback, long intensifyCardObjectID, double probabilityRate, double priceRate, long[] materialCardObjectID)`
- `lockCard(Action<Client.NetworkHandler> callback, long cardObjectID, bool isLock)`
- `multiEquip(Action<Client.NetworkHandler> callback, long[] cardObjectID)`
- `multiLock(Action<Client.NetworkHandler> callback, long[] cardObjectID, bool isLock)`
- `multiUnequip(Action<Client.NetworkHandler> callback, long[] cardObjectID)`
- `sell(Action<Client.NetworkHandler> callback, long cardObjectID)`
- `sellBundle(Action<Client.NetworkHandler> callback, long[] sellArray)`
- `unequip(Action<Client.NetworkHandler> callback, long cardObjectID)`
- `upgrade(Action<Client.NetworkHandler, CardIntensify> callback, long requestCardObjectID, double priceRate, long targetCardObjectID)`

## Game

- `RefreshFirstClearCard(short musicCode, Action<Client.NetworkHandler> callback)`
- `ResultPlayComplete(Client.NetworkHandler handle, Game.StageCompleteDelegate callback)`
- `arenaLeagueStart(Action<Client.NetworkHandler, List<SimpleNotice>, int, int, long> callback, short musicCode, short difficult)`
- `getFavorites(Action<Client.NetworkHandler, FavoriteInfo> callback)`
- `getMyRecords(Action<Client.NetworkHandler, List<MyRecord>> callback, short musicCode, string year)`
- `getMyWorldRecords(Action<Client.NetworkHandler, List<MyRecord>, int, int, int, List<LeaderCard>> callback, short musicCode, short worldRecordCode)`
- `getStageStatus(Action<Client.NetworkHandler, Challenge, int> callback)`
- `getUserInfo(Action<Client.NetworkHandler, LeagueWeeklyInfo.Ranking, ArenaWeeklyInfo.Ranking, int> callback, long targetUserObjectID)`
- `giveUpChallenge(Action<Client.NetworkHandler> callback)`
- `provideRewardAgain(Action<Client.NetworkHandler, List<RecentProvide>> callback, long transactionID)`
- `rehearsalStageStart(Action<Client.NetworkHandler, List<SimpleNotice>, int> callback, short musicCode, short difficult)`
- `setFavorite(Action<Client.NetworkHandler> p, List<short> musicAdd, List<short> musicRemove, List<short> groupAdd, List<short> groupRemove)`
- `setFavorites(Action<Client.NetworkHandler> callback, List<int> musicAdd, List<int> musicRemove, List<int> groupAdd, List<int> groupRemove)`
- `stageStart(Action<Client.NetworkHandler, List<SimpleNotice>, int, int, long> callback, short musicCode, short difficult, bool isADFree)`
- `superstarLeagueStart(Action<Client.NetworkHandler> callback, int today, short difficult)`
- `tutorialStepComplete(Action<Client.NetworkHandler, List<RecentProvide>> callback, short step)`

## LeagueWeekly

- `getRank(Action<Client.NetworkHandler, LeagueWeeklyInfo> callback)`
- `getWeeklyReward(Action<Client.NetworkHandler, LeagueWeeklyReward> callback)`
- `jumpUp(Action<Client.NetworkHandler> callback)`
- `takeLeagueGiftAll(Action<Client.NetworkHandler, List<GiveSendHeadphone>> callback)`

## LiveTheme

- `applyBackground(Action<Client.NetworkHandler> callback, long objectID, bool apply)`
- `equip(Action<Client.NetworkHandler> callback, long objectID, bool equip)`
- `getList(Action<Client.NetworkHandler, short, List<short>, List<short>> callback)`
- `setLeader(Action<Client.NetworkHandler> callback, long themeCode, bool isSet)`

## Platform

- `getClientIP(Action<Client.NetworkHandler, string> callback)`
- `getRegion(Action<Client.NetworkHandler, string, bool> callback)`
- `getTimestamp(Action<Client.NetworkHandler, long> callback, bool isIgnoreAsset)`

## PostBox

- `delete(Action<Client.NetworkHandler> callback, long messageObjectID)`
- `getMessageList(Action<Client.NetworkHandler> callback)`
- `pullNoticeMessage(Action<Client.NetworkHandler, List<SimpleNotice>, int> callback)`
- `takeAttachment(Action<Client.NetworkHandler, List<RecentProvide>> callback, long messageObjectID, bool isLimited)`
- `takeAttachmentAll(Action<Client.NetworkHandler, List<RecentProvide>> callback)`
- `takeAttachmentSelectItem(Action<Client.NetworkHandler, List<RecentProvide>> callback, long messageID, int cardCode, bool isLimited)`

## Promotion

- `getAdminInfo(Action<Client.NetworkHandler, List<ADInfo>> callback)`
- `getCollectEventInfo(Action<Client.NetworkHandler, CollectEventInfo> callback, short code)`
- `getGMEvent(Action<Client.NetworkHandler, GameEventInfo> callback)`
- `getNewsData(Action<Client.NetworkHandler, List<News>> callback)`
- `getUpdateNoticeData(Action<Client.NetworkHandler, UpdateNotice> callback)`
- `playGotcha(Action<Client.NetworkHandler, PlayGotcha> callback, int code, CollectEventBoxOpenType type)`
- `provideAdminReward(Action<Client.NetworkHandler, List<RecentProvide>> callback, ADType type)`

## StarPass

- `buyPremiumPassBegin(Action<Client.NetworkHandler, Nullable<long>> callback, short srarPassCode, string clientVersion, Channel channel)`
- `buyPremiumPassCheck(Action<Client.NetworkHandler, RecentProvideWithEvents> callback, long purchaseObjectID, string base64EncodedReceipt, Channel channel)`
- `buyTier(Action<Client.NetworkHandler, StarPassStateInfo> callback, int starpassDataCode, short changeTierLevel)`
- `getMissionList(Action<Client.NetworkHandler, List<MissionInfo>> callback)`
- `getMissionReward(Action<Client.NetworkHandler, List<RecentProvide>> callback, long progressId)`
- `getPassStatus(Action<Client.NetworkHandler, List<StarPassStateInfo>> callback)`
- `getTierReward(Action<Client.NetworkHandler, List<RecentProvide>> callback, int starpassID, int tier, bool premium)`
- `getTierRewardAll(Action<Client.NetworkHandler, List<RecentProvide>> callback, int starpassID)`

## Store

- `buyArtistPack(Action<Client.NetworkHandler, List<RecentProvide>> callback, short code)`
- `buyArtistPackBegin(Action<Client.NetworkHandler, Nullable<long>> callback, short code, string clientVersion, Channel channel)`
- `buyArtistPackCheck(Action<Client.NetworkHandler, RecentProvideWithEvents> callback, long purchaseObjectID, string base64EncodedReceipt, Channel channel)`
- `buyCardPack(Action<Client.NetworkHandler, List<RecentProvide>> callback, short code)`
- `buyCardPack(Action<Client.NetworkHandler> callback, short code, long targetUserObjectID, string description)`
- `buyDiamondBegin(Action<Client.NetworkHandler, Nullable<long>> callback, short code, string clientVersion, Channel channel)`
- `buyDiamondCheck(Action<Client.NetworkHandler, RecentProvideWithEvents> callback, long purchaseObjectID, string base64EncodedReceipt, Channel channel)`
- `buyHeadphone(Action<Client.NetworkHandler, List<RecentProvide>> callback, short code)`
- `buyHeadphone(Action<Client.NetworkHandler> callback, short code, long targetUserObjectID, string description)`
- `buyInvenExpand(Action<Client.NetworkHandler> callback)`
- `buyLobbyBgItem(Action<Client.NetworkHandler> callback, short code)`
- `buyLobbyBgItemBegin(Action<Client.NetworkHandler, Nullable<long>> callback, short code, string clientVersion, Channel channel)`
- `buyLobbyBgItemCheck(Action<Client.NetworkHandler, RecentProvideWithEvents> callback, long purchaseObjectID, string base64EncodedReceipt, Channel channel)`
- `buyMyStore(Action<Client.NetworkHandler, List<RecentProvide>> callback, long code)`
- `buyPopupStoreBegin(Action<Client.NetworkHandler, Nullable<long>> callback, short code, string clientVersion, Channel channel)`
- `buyPopupStoreCheck(Action<Client.NetworkHandler, RecentProvideWithEvents> callback, long purchaseObjectID, string base64EncodedReceipt, Channel channel)`
- `buyRecommendItem(Action<Client.NetworkHandler, List<RecentProvide>> callback, short code)`
- `buyRecommendItemBegin(Action<Client.NetworkHandler, Nullable<long>> callback, short code, string clientVersion, Channel channel)`
- `buyRecommendItemCheck(Action<Client.NetworkHandler, RecentProvideWithEvents> callback, long purchaseObjectID, string base64EncodedReceipt, Channel channel)`
- `buyRhythmPoint(Action<Client.NetworkHandler, List<RecentProvide>> callback, short code)`
- `buyRhythmPoint(Action<Client.NetworkHandler> callback, short code, long targetUserObjectID, string description)`
- `buySpecialItem(Action<Client.NetworkHandler, List<RecentProvide>> callback, short code)`
- `checkDuplicateItem(Action<Client.NetworkHandler, DuplicateItemCheck> callback, short storeType, int storeCode)`
- `equipArtistPack(Action<Client.NetworkHandler> callback, short code, bool isEquip)`
- `getBuyCount(Action<Client.NetworkHandler, List<BuyCount>> callback)`
- `getConsumableItemCount(Action<Client.NetworkHandler, List<ConsumableItemCount>> callback)`
- `getLimitedBuyCount(Action<Client.NetworkHandler> callback)`
- `getMembership(Action<Client.NetworkHandler, List<MembershipReward>> callback)`
- `getMyArtistPack(Action<Client.NetworkHandler, List<ArtistPackContext>> callback)`
- `getMyStoreInfo(Action<Client.NetworkHandler, MyStoreInfo> callback)`
- `getPointReward(Action<Client.NetworkHandler, List<RecentProvide>> callback, short code, Nullable<int> cardCode)`
- `getPurchaseEvent(Action<Client.NetworkHandler, List<PurchaseEventStatus>> callback)`
- `getSelectArtistCardItem(Action<Client.NetworkHandler, List<RecentProvide>, List<CardControl.Data>> callback, long storeCode, int groupCode)`
- `getSelectCardItem(Action<Client.NetworkHandler, List<RecentProvide>> callback, long storeCode, int cardCode)`
- `getStoreCardPackPoint(Action<Client.NetworkHandler, List<PointRewardInfo>> callback, bool loginState)`
- `isAvailablePopupStore(Action<Client.NetworkHandler, List<AvailablePopupStore>> callback, List<short> popupStoreCodeList, Action<int, AvailablePopupStore> availableListener)`
- `resetMyStoreList(Action<Client.NetworkHandler, MyStoreInfo> callback, int resetCount)`
